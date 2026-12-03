import { Injectable } from '@nestjs/common';
import { Holy365BibleRepository } from '@/holy365/bible/infrastructure/holy365-bible.repository';
import { Holy365QtGenerator } from '@/holy365/qt/infrastructure/holy365-qt-generator.service';
import { Holy365QtRepository, Holy365QtRow } from '@/holy365/qt/infrastructure/holy365-qt.repository';
import {
  buildQtPrompt,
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
  ) {}

  /** 지난 QT 다음 본문을 권한다 */
  async suggestion(userId: number): Promise<Holy365Passage & { verseCount: number }> {
    const last = await this.qtRepository.latest(userId);
    if (!last) {
      const count = await this.bibleRepository.verseCountOf(HOLY365_QT_VERSION, HOLY365_QT_FIRST_CHAPTER.book, HOLY365_QT_FIRST_CHAPTER.chapter);
      const passage = suggestNextPassage(null, count);
      return { ...passage, verseCount: count };
    }
    const currentCount = await this.bibleRepository.verseCountOf(HOLY365_QT_VERSION, last.book, last.chapter);
    const next = nextChapterOf(last.book, last.chapter);
    const nextCount = await this.bibleRepository.verseCountOf(HOLY365_QT_VERSION, next.book, next.chapter);
    const passage = suggestNextPassage(last, currentCount, nextCount);

    return { ...passage, verseCount: passage.chapter === last.chapter && passage.book === last.book ? currentCount : nextCount };
  }

  async create(userId: number, passage: Holy365Passage): Promise<Holy365QtRow> {
    if (!this.generator.isConfigured()) throw Holy365Errors.qtNotConfigured();
    const verseCount = await this.bibleRepository.verseCountOf(HOLY365_QT_VERSION, passage.book, passage.chapter);
    if (!validatePassage(passage, verseCount)) throw Holy365Errors.qtInvalidPassage();
    if ((await this.qtRepository.countSince(userId, kstTodayStartUtc())) >= HOLY365_QT_DAILY_LIMIT) throw Holy365Errors.qtDailyLimit();

    const verses = (await this.bibleRepository.verses(HOLY365_QT_VERSION, passage.book, passage.chapter)).filter(
      row => row.verse >= passage.verseFrom && row.verse <= passage.verseTo,
    );
    if (verses.length === 0) throw Holy365Errors.qtInvalidPassage();

    const prompt = buildQtPrompt(passage, verses);
    const raw = await this.generator.complete(prompt.system, prompt.user);
    const content = raw ? parseQtResult(raw) : null;
    if (!content) throw Holy365Errors.qtGenerateFailed();

    return this.qtRepository.create({ userId, versionCode: HOLY365_QT_VERSION, ...passage, verses, ...content });
  }

  async get(userId: number, id: number): Promise<Holy365QtRow> {
    const qt = await this.qtRepository.findMine(userId, id);
    if (!qt) throw Holy365Errors.qtNotFound();
    return qt;
  }

  list(userId: number, before?: number): Promise<Holy365QtRow[]> {
    return this.qtRepository.list(userId, 30, before);
  }

  /** 내 답과 생각 정리 저장 — 질문 수에 맞춰 정리한다 */
  async save(userId: number, id: number, input: { answers: unknown[]; reflection: string }): Promise<Holy365QtRow> {
    const qt = await this.get(userId, id);
    const answers = sanitizeAnswers(input.answers, qt.questions.length);
    if (!answers || input.reflection.length > HOLY365_QT_REFLECTION_MAX) throw Holy365Errors.qtTooLong();

    await this.qtRepository.saveAnswers(userId, id, answers, input.reflection);
    return this.get(userId, id);
  }

  async delete(userId: number, id: number): Promise<void> {
    await this.get(userId, id);
    await this.qtRepository.delete(userId, id);
  }
}
