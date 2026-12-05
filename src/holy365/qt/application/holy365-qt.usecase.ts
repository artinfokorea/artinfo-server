import { Injectable } from '@nestjs/common';
import { isValidChapter } from '@/holy365/bible/domain/holy365-books';
import { normalizeQtTag, normalizeQtTags } from '@/holy365/qt/domain/holy365-qt-tags';
import { randomBytes } from 'crypto';
import * as sharp from 'sharp';
import { ObjectCannedACL } from '@aws-sdk/client-s3';
import { AwsS3Service } from '@/aws/s3/aws-s3.service';
import { UploadFile } from '@/common/type/type';
import { isAllowedAvatar } from '@/holy365/user/domain/service/holy365-avatar-policy';
import { HOLY365_QT_IMAGE_MAX_SIDE, HOLY365_QT_MAX_IMAGES, qtImagePath, sanitizeQtImages } from '@/holy365/qt/domain/holy365-qt-images';
import { Holy365BibleRepository } from '@/holy365/bible/infrastructure/holy365-bible.repository';
import { Holy365QtGenerator } from '@/holy365/qt/infrastructure/holy365-qt-generator.service';
import { Holy365QtRepository, Holy365QtRow } from '@/holy365/qt/infrastructure/holy365-qt.repository';
import {
  buildQtPrompt,
  endChapterOf,
  HOLY365_QT_DAILY_LIMIT,
  HOLY365_QT_FIRST_CHAPTER,
  HOLY365_QT_REFLECTION_MAX,
  Holy365Passage,
  nextChapterOf,
  parseQtResult,
  sanitizeAnswers,
  suggestNextPassage,
  validatePassage,
} from '@/holy365/qt/domain/holy365-qt';
import { kstDateOf } from '@/holy365/common/holy365-kst';
import { Holy365Errors } from '@/holy365/common/holy365.exception';

/** QT 본문은 한국어 개역개정으로 */
export const HOLY365_QT_VERSION = 'NKRV';

/** 오늘(한국 시간) 0시를 UTC 'YYYY-MM-DD HH:MM:SS' 로 */
export function kstTodayStartUtc(now: Date = new Date()): string {
  const start = new Date(Date.parse(`${kstDateOf(now)}T00:00:00Z`) - 9 * 60 * 60 * 1000);
  return start.toISOString().slice(0, 19).replace('T', ' ');
}

@Injectable()
export class Holy365QtUseCase {
  constructor(
    private readonly qtRepository: Holy365QtRepository,
    private readonly bibleRepository: Holy365BibleRepository,
    private readonly generator: Holy365QtGenerator,
    private readonly awsS3Service: AwsS3Service,
  ) {}

  /** 지난 QT 다음 본문을 권한다 */
  async suggestion(userId: number): Promise<Holy365Passage & { verseCount: number }> {
    const last = await this.qtRepository.latest(userId);
    if (!last) {
      const count = await this.bibleRepository.verseCountOf(HOLY365_QT_VERSION, HOLY365_QT_FIRST_CHAPTER.book, HOLY365_QT_FIRST_CHAPTER.chapter);
      const passage = suggestNextPassage(null, count);
      return { ...passage, verseCount: count };
    }
    const lastChapter = endChapterOf(last);
    const currentCount = await this.bibleRepository.verseCountOf(HOLY365_QT_VERSION, last.book, lastChapter);
    const next = nextChapterOf(last.book, lastChapter);
    const nextCount = await this.bibleRepository.verseCountOf(HOLY365_QT_VERSION, next.book, next.chapter);
    const passage = suggestNextPassage(last, currentCount, nextCount);

    return { ...passage, verseCount: passage.chapter === lastChapter && passage.book === last.book ? currentCount : nextCount };
  }

  async create(userId: number, passage: Holy365Passage): Promise<Holy365QtRow> {
    if (!this.generator.isConfigured()) throw Holy365Errors.qtNotConfigured();
    const chapterTo = endChapterOf(passage);
    // 권의 장 수 안인지 먼저 본다 — 그 전에 끊어 없는 장을 읽지 않는다
    if (!isValidChapter(passage.book, passage.chapter) || !isValidChapter(passage.book, chapterTo) || chapterTo < passage.chapter)
      throw Holy365Errors.qtInvalidPassage();

    const chapters = Array.from({ length: chapterTo - passage.chapter + 1 }, (_, i) => passage.chapter + i);
    const verseCounts = await Promise.all(chapters.map(chapter => this.bibleRepository.verseCountOf(HOLY365_QT_VERSION, passage.book, chapter)));
    if (!validatePassage(passage, verseCounts)) throw Holy365Errors.qtInvalidPassage();
    if ((await this.qtRepository.countSince(userId, kstTodayStartUtc())) >= HOLY365_QT_DAILY_LIMIT) throw Holy365Errors.qtDailyLimit();

    const verses: { chapter: number; verse: number; text: string }[] = [];
    const chapterRows = await Promise.all(chapters.map(chapter => this.bibleRepository.verses(HOLY365_QT_VERSION, passage.book, chapter)));
    for (const [index, rows] of chapterRows.entries()) {
      const chapter = chapters[index];
      for (const row of rows) {
        const afterStart = chapter > passage.chapter || row.verse >= passage.verseFrom;
        const beforeEnd = chapter < chapterTo || row.verse <= passage.verseTo;
        if (afterStart && beforeEnd) verses.push({ chapter, verse: row.verse, text: row.text });
      }
    }
    if (verses.length === 0) throw Holy365Errors.qtInvalidPassage();

    const normalized = { book: passage.book, chapter: passage.chapter, verseFrom: passage.verseFrom, chapterTo, verseTo: passage.verseTo };
    const prompt = buildQtPrompt(normalized, verses);
    const raw = await this.generator.complete(prompt.system, prompt.user);
    const content = raw ? parseQtResult(raw) : null;
    if (!content) throw Holy365Errors.qtGenerateFailed();

    return this.qtRepository.create({ userId, versionCode: HOLY365_QT_VERSION, ...normalized, verses, ...content });
  }

  async get(userId: number, id: number): Promise<Holy365QtRow> {
    const qt = await this.qtRepository.findMine(userId, id);
    if (!qt) throw Holy365Errors.qtNotFound();
    return qt;
  }

  /** 내 QT 목록 — tag 를 주면 그 태그가 붙은 것만 (#Grace 로 찾아도 grace) */
  async list(userId: number, before?: number, tag?: string): Promise<Holy365QtRow[]> {
    if (tag === undefined || tag === '') return this.qtRepository.list(userId, 30, before);
    const normalized = normalizeQtTag(tag);
    return normalized ? this.qtRepository.list(userId, 30, before, normalized) : [];
  }

  /** 내 태그 — 많이 쓴 순, 같으면 가나다순 */
  async tags(userId: number): Promise<{ tag: string; count: number }[]> {
    const rows = await this.qtRepository.tags(userId);
    return [...rows].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ko'));
  }

  /** 사진 올리기 — 비율은 그대로, 긴 변 1600px WebP 로 줄여 저장 (QT 저장 전에 먼저 올리고 받은 주소를 save 에 넣는다) */
  async uploadImages(userId: number, files: UploadFile[] | undefined): Promise<string[]> {
    if (!files?.length) throw Holy365Errors.qtInvalidImage();
    if (files.length > HOLY365_QT_MAX_IMAGES) throw Holy365Errors.qtTooManyImages();
    if (files.some(file => !isAllowedAvatar(file.mimetype, file.size))) throw Holy365Errors.qtInvalidImage();

    const urls: string[] = [];
    for (const file of files) {
      let image: Buffer;
      try {
        image = await sharp(file.buffer)
          .rotate()
          .resize(HOLY365_QT_IMAGE_MAX_SIDE, HOLY365_QT_IMAGE_MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
      } catch {
        throw Holy365Errors.qtInvalidImage();
      }
      const result = await this.awsS3Service.uploadStream(
        image,
        'image/webp',
        qtImagePath(userId, randomBytes(6).toString('hex'), Date.now()),
        undefined,
        ObjectCannedACL.public_read,
      );
      urls.push(result!.location);
    }

    return urls;
  }

  /** 내 답 · 생각 정리 · 사진 · 태그 저장 — images · tags 를 보내지 않으면 기존 값을 그대로 둔다. 빠진 사진은 S3 에서 지운다 */
  async save(userId: number, id: number, input: { answers: unknown[]; reflection: string; images?: unknown; tags?: unknown }): Promise<Holy365QtRow> {
    const qt = await this.get(userId, id);
    const answers = sanitizeAnswers(input.answers, qt.questions.length);
    if (!answers || input.reflection.length > HOLY365_QT_REFLECTION_MAX) throw Holy365Errors.qtTooLong();

    const previous = qt.images ?? [];
    let images = previous;
    if (input.images !== undefined) {
      if (Array.isArray(input.images) && input.images.length > HOLY365_QT_MAX_IMAGES) throw Holy365Errors.qtTooManyImages();
      const sanitized = sanitizeQtImages(input.images, userId);
      if (!sanitized) throw Holy365Errors.qtInvalidImage();
      images = sanitized;
    }

    let tags = qt.tags ?? [];
    if (input.tags !== undefined) {
      const normalized = normalizeQtTags(input.tags);
      if (!normalized) throw Holy365Errors.qtInvalidTags();
      tags = normalized;
    }

    await this.qtRepository.saveAnswers(userId, id, answers, input.reflection, images, tags);
    const removed = previous.filter(url => !images.includes(url));
    if (removed.length) await this.awsS3Service.deleteByUrls(removed).catch(() => undefined);

    return this.get(userId, id);
  }

  async delete(userId: number, id: number): Promise<void> {
    const qt = await this.get(userId, id);
    await this.qtRepository.delete(userId, id);
    if (qt.images?.length) await this.awsS3Service.deleteByUrls(qt.images).catch(() => undefined);
  }
}
