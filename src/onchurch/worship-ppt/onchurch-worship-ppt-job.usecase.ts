import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ObjectCannedACL } from '@aws-sdk/client-s3';
import { Queue } from 'bullmq';
import * as sharp from 'sharp';
import { AwsS3Service } from '@/aws/s3/aws-s3.service';
import { UploadFile } from '@/common/type/type';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { BibleRangeResult, findVerses } from '@/onchurch/worship-ppt/bible-text';
import { OnchurchAiUsageRepository } from '@/onchurch/worship-ppt/onchurch-ai-usage.repository';
import { OnchurchBibleRepository } from '@/onchurch/worship-ppt/onchurch-bible.repository';
import { OnchurchExtractWorshipOrderUseCase } from '@/onchurch/worship-ppt/onchurch-extract-worship-order.usecase';
import { OnchurchWorshipPptJobRepository, WorshipPptJobFile, WorshipPptJobRow } from '@/onchurch/worship-ppt/onchurch-worship-ppt-job.repository';
import { RESPONSIVE_READING_TEXT } from '@/onchurch/worship-ppt/responsive-reading-text';
import { CREED, HYMN_PAGES } from '@/onchurch/worship-ppt/worship-material-catalog';
import {
  bibleRanges,
  buildWorshipDeck,
  deckFileName,
  DEFAULT_TEMPLATE_ID,
  findBlocks,
  rangeLabel,
  TEMPLATE_IDS,
  worshipTemplate,
} from '@/onchurch/worship-ppt/worship-deck';
import { Deck, deckImageKeys, renderDeckPptx, sanitizeDeck } from '@/onchurch/worship-ppt/worship-slides';
import { WorshipOrderGptService } from '@/onchurch/worship-ppt/worship-order-gpt.service';

export const ONCHURCH_WORSHIP_PPT_QUEUE = 'onchurch-worship-ppt';
export type OnchurchWorshipPptQueueJob = { jobId: number };

const LIST_LIMIT = 30;
const MASTER_LIST_LIMIT = 100;
// 서버가 다시 켜지는 등으로 끝나지 못한 작업은 이 시간이 지나면 실패로 보여 준다.
const STALE_MS = 20 * 60 * 1000;
const HEX = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_COLORS = { main: '#1f3a5f', point: '#3b82c4' };
const PPTX_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const HYMNAL_PREFIX = 'prod/onchurch/hymnal/';
// 새찬송가 악보 메모리 보관(오래 안 쓴 것부터 버림). data URL 글자 수 기준 약 150MB.
const HYMNAL_CACHE_CHARS = 150 * 1024 * 1024;
const hymnalCache = new Map<string, string>();
let hymnalCacheChars = 0;
// 편집 화면이 그림을 불러오는 주소의 유효 시간
const IMAGE_URL_SECONDS = 6 * 60 * 60;

export type WorshipPptJobView = {
  id: number;
  status: 'pending' | 'processing' | 'done' | 'failed';
  bulletinName: string;
  templateId: string;
  files: { name: string; slides: number; editable: boolean }[];
  error: string | null;
  createdAt: Date;
};

export type MasterWorshipPptJobView = WorshipPptJobView & { deleted: boolean; hasBulletin: boolean };

/** 주보를 올리면 서버에서 예배 순서를 읽고 PPT 까지 만든다. 화면을 닫아도 작업은 계속된다. */
@Injectable()
export class OnchurchWorshipPptJobUseCase {
  private readonly logger = new Logger(OnchurchWorshipPptJobUseCase.name);
  // 다시 만드는 중인 .pptx (작업:파일 → 진행 중인 일)
  private readonly rendering = new Map<string, Promise<void>>();

  constructor(
    @InjectQueue(ONCHURCH_WORSHIP_PPT_QUEUE) private readonly queue: Queue<OnchurchWorshipPptQueueJob>,
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    private readonly extract: OnchurchExtractWorshipOrderUseCase,
    private readonly managerResolver: OnchurchChurchManagerResolver,
    private readonly jobs: OnchurchWorshipPptJobRepository,
    private readonly bible: OnchurchBibleRepository,
    private readonly usage: OnchurchAiUsageRepository,
    private readonly gpt: WorshipOrderGptService,
    private readonly s3: AwsS3Service,
  ) {}

  async create(userId: number, file: UploadFile | undefined, options: { templateId?: string; main?: string; point?: string }): Promise<WorshipPptJobView> {
    const { church } = await this.extract.reserve(userId, file);
    const templateId = options.templateId && TEMPLATE_IDS.includes(options.templateId) ? options.templateId : DEFAULT_TEMPLATE_ID;
    const colors = {
      main: options.main && HEX.test(options.main) ? options.main : DEFAULT_COLORS.main,
      point: options.point && HEX.test(options.point) ? options.point : DEFAULT_COLORS.point,
    };
    const bulletinName = decodeFileName(file!.originalname).normalize('NFC').slice(0, 255);
    const job = await this.jobs.create({ churchId: church.id, userId, bulletinName, templateId, colors });
    try {
      const uploaded = await this.s3.uploadStream(
        file!.buffer,
        file!.mimetype,
        `onchurch/worship-ppt/${church.id}/${job.id}/bulletin`,
        undefined,
        ObjectCannedACL.private,
      );
      await this.jobs.update(job.id, { bulletinKey: uploaded!.key });
      await this.queue.add('build', { jobId: job.id }, { removeOnComplete: true, removeOnFail: 100 });
    } catch (e) {
      this.logger.error(`예배 PPT 작업 등록 실패(job=${job.id}): ${(e as Error).message}`);
      await this.jobs.update(job.id, { status: 'failed', error: '주보를 올리지 못했어요. 잠시 후 다시 시도해 주세요.' });
      throw new BadRequestException('주보를 올리지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
    return this.view(job);
  }

  async list(userId: number): Promise<WorshipPptJobView[]> {
    const { church } = await this.extract.getManagedChurch(userId);
    return (await this.jobs.listByChurch(church.id, LIST_LIMIT)).map(job => this.view(job));
  }

  async downloadUrl(userId: number, jobId: number, index: number): Promise<{ url: string; name: string }> {
    return this.fileUrl(await this.findOwned(userId, jobId), index);
  }

  /** 마스터: 한 교회가 만든 PPT 목록. 교회가 목록에서 지운 작업도 보여 준다(파일은 이미 지워져 받을 수 없다). */
  async masterList(userId: number, churchId: number): Promise<MasterWorshipPptJobView[]> {
    await this.assertMaster(userId);
    return (await this.jobs.listByChurchForMaster(churchId, MASTER_LIST_LIMIT)).map(job => ({
      ...this.view(job),
      deleted: job.deletedAt !== null,
      hasBulletin: job.deletedAt === null && Boolean(job.bulletinKey),
    }));
  }

  /** 마스터: 교회가 만든 PPT 내려받기 주소 */
  async masterDownloadUrl(userId: number, jobId: number, index: number): Promise<{ url: string; name: string }> {
    await this.assertMaster(userId);
    const job = await this.jobs.findById(jobId);
    if (!job) throw new NotFoundException('PPT를 찾을 수 없어요.');
    return this.fileUrl(job, index);
  }

  /** 마스터: 교회가 올린 주보 원본 내려받기 주소 */
  async masterBulletinUrl(userId: number, jobId: number): Promise<{ url: string; name: string }> {
    await this.assertMaster(userId);
    const job = await this.jobs.findById(jobId);
    if (!job?.bulletinKey) throw new NotFoundException('주보 파일을 찾을 수 없어요.');
    return { url: await this.s3.presignGet(job.bulletinKey, 300, job.bulletinName), name: job.bulletinName };
  }

  private async assertMaster(userId: number): Promise<void> {
    const user = await this.userRepository.findOneOrThrowById(userId);
    if (user.role !== ONCHURCH_USER_ROLE.MASTER) throw new ForbiddenException('마스터 권한이 필요합니다.');
  }

  private async fileUrl(job: WorshipPptJobRow, index: number): Promise<{ url: string; name: string }> {
    const file = job.files[index];
    if (job.status !== 'done' || !file) throw new NotFoundException('PPT 파일을 찾을 수 없어요.');
    // 웹에서 고친 내용이 아직 .pptx 에 안 들어갔으면 지금 만든다.
    if ((file.deckRev ?? 0) !== (file.pptxRev ?? 0)) {
      try {
        await this.renderLatest(job.id, index);
      } catch (e) {
        this.logger.error(`예배 PPT 다시 만들기 실패(job=${job.id}/${index}): ${(e as Error).message}`);
        throw new BadRequestException('고친 PPT 파일을 만들지 못했어요. 잠시 후 다시 받아 주세요.');
      }
    }
    return { url: await this.s3.presignGet(file.key, 300, file.name), name: file.name };
  }

  async delete(userId: number, jobId: number): Promise<void> {
    const job = await this.findOwned(userId, jobId);
    await this.jobs.delete(job.id);
    // 편집하며 올린 그림도 함께 지운다(이 작업 폴더 안의 것만).
    const images: string[] = [];
    for (const file of job.files) {
      if (!file.deckKey) continue;
      try {
        const prefix = jobPrefix(file);
        images.push(...deckImageKeys(await this.readDeck(file.deckKey)).filter(k => k.startsWith(prefix)));
      } catch {
        // 못 읽으면 그림은 남겨 둔다.
      }
    }
    await this.s3.deleteKeys([
      ...new Set([...job.files.flatMap(f => [f.key, ...(f.deckKey ? [f.deckKey] : [])]), ...images, ...(job.bulletinKey ? [job.bulletinKey] : [])]),
    ]);
  }

  /** 웹 편집기가 여는 슬라이드 데이터. 그림은 잠깐 쓰는 주소를 함께 보낸다. */
  async getDeck(userId: number, jobId: number, index: number): Promise<{ name: string; deck: Deck; images: Record<string, string> }> {
    const { file } = await this.findEditable(userId, jobId, index);
    const deck = await this.readDeck(file.deckKey!);
    const images: Record<string, string> = {};
    for (const key of deckImageKeys(deck)) images[key] = await this.s3.presignGet(key, IMAGE_URL_SECONDS);
    return { name: file.name, deck, images };
  }

  /** 웹에서 고친 슬라이드를 저장하고 .pptx 를 다시 만든다. */
  async saveDeck(userId: number, jobId: number, index: number, input: unknown): Promise<{ slides: number }> {
    const { job, file } = await this.findEditable(userId, jobId, index);
    const prefix = jobPrefix(file);
    let deck: Deck;
    try {
      deck = sanitizeDeck(input, key => key.startsWith(HYMNAL_PREFIX) || key.startsWith(prefix));
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    // 슬라이드 데이터만 저장하고 바로 답한다. 악보가 많은 .pptx 는 만들고 올리는 데 몇 초 걸려 뒤에서 만든다.
    await this.s3.uploadStream(Buffer.from(JSON.stringify(deck)), 'application/json', stripEnv(file.deckKey!), undefined, ObjectCannedACL.private);
    await this.jobs.patchFile(job.id, index, { slides: deck.slides.length, deckRev: (file.deckRev ?? 0) + 1 });
    void this.renderLatest(job.id, index).catch(e => this.logger.error(`예배 PPT 다시 만들기 실패(job=${job.id}/${index}): ${(e as Error).message}`));
    return { slides: deck.slides.length };
  }

  /** 마지막으로 저장한 슬라이드로 .pptx 를 다시 만든다. 같은 파일은 차례로 만든다. */
  private renderLatest(jobId: number, index: number): Promise<void> {
    const key = `${jobId}:${index}`;
    const run = (this.rendering.get(key) ?? Promise.resolve())
      .catch(() => undefined)
      .then(async () => {
        const job = await this.jobs.findById(jobId);
        const file = job?.files[index];
        if (!job || !file?.deckKey || (file.deckRev ?? 0) === (file.pptxRev ?? 0)) return;
        const rev = file.deckRev ?? 0;
        const buffer = await renderDeckPptx(await this.readDeck(file.deckKey), k => this.loadImage(k));
        await this.s3.uploadStream(buffer, PPTX_TYPE, stripEnv(file.key), undefined, ObjectCannedACL.private);
        await this.jobs.patchFile(jobId, index, { pptxRev: rev });
      });
    this.rendering.set(key, run);
    void run
      .finally(() => {
        if (this.rendering.get(key) === run) this.rendering.delete(key);
      })
      .catch(() => undefined);
    return run;
  }

  /** 편집 화면에서 슬라이드에 넣을 그림을 올린다. PNG 로 바꿔 이 작업 폴더에 둔다. */
  async uploadImage(userId: number, jobId: number, index: number, file: UploadFile | undefined): Promise<{ key: string; url: string; ratio: number }> {
    const { file: target } = await this.findEditable(userId, jobId, index);
    if (!file || !/^image\/(png|jpe?g|webp|gif)$/.test(file.mimetype)) throw new BadRequestException('PNG·JPG·WEBP·GIF 그림만 넣을 수 있어요.');
    let png: { data: Buffer; info: sharp.OutputInfo };
    try {
      png = await sharp(file.buffer)
        .rotate()
        .resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer({ resolveWithObject: true });
    } catch {
      throw new BadRequestException('그림을 읽지 못했어요.');
    }
    const name = `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
    const uploaded = await this.s3.uploadStream(png.data, 'image/png', stripEnv(jobPrefix(target)) + name, undefined, ObjectCannedACL.private);
    return { key: uploaded!.key, url: await this.s3.presignGet(uploaded!.key, IMAGE_URL_SECONDS), ratio: png.info.width / png.info.height };
  }

  /** 큐 워커가 부른다. 실패해도 예외를 던지지 않고 작업에 이유를 남긴다. */
  async process(jobId: number): Promise<void> {
    const job = await this.jobs.findById(jobId);
    if (!job || job.status === 'done') return;
    await this.jobs.update(job.id, { status: 'processing', error: null });
    try {
      const files = await this.build(job);
      await this.jobs.update(job.id, { status: 'done', files, bulletinKey: null, error: null });
      for (let i = 0; i < files.length; i++) await this.usage.record(job.churchId, job.userId, 'worship-ppt');
    } catch (e) {
      const message = e instanceof UserFacingError ? e.message : 'PPT를 만들지 못했어요. 잠시 후 다시 올려 주세요.';
      this.logger.error(`예배 PPT 만들기 실패(job=${job.id}): ${(e as Error).message}`);
      await this.jobs.update(job.id, { status: 'failed', error: message, bulletinKey: null });
    }
    // 주보 원본은 PPT 를 만든 뒤 바로 지운다.
    if (job.bulletinKey) await this.s3.deleteKeys([job.bulletinKey]);
  }

  private async build(job: WorshipPptJobRow): Promise<WorshipPptJobFile[]> {
    if (!job.bulletinKey) throw new UserFacingError('주보 파일이 없어요. 다시 올려 주세요.');
    const church = await this.managerResolver.resolveManagedChurch(job.userId, 'ppt');
    if (!church || church.id !== job.churchId) throw new UserFacingError('교회 관리자만 사용할 수 있어요.');
    const owner = await this.userRepository.findOneOrThrowById(church.ownerId);

    const bulletin = Buffer.from(await this.s3.readObject(job.bulletinKey));
    const mimetype = sniffType(bulletin);
    let extraction;
    try {
      extraction = await this.gpt.extract(bulletin, mimetype, job.bulletinName);
    } catch {
      throw new UserFacingError('주보를 읽지 못했어요. 더 선명한 파일로 다시 올려 주세요.');
    }
    const services = extraction.services.filter(s => s.items.length > 0);
    if (services.length === 0) throw new UserFacingError('이 파일에서 예배 순서를 찾지 못했어요. 예배 순서가 있는 면을 선명하게 찍어 다시 올려 주세요.');

    // 성경 본문은 사용 허락 전이라 테스트 교회만 넣는다(OnchurchBibleUseCase 와 같은 기준).
    const verses = new Map<string, BibleRangeResult>();
    if (owner.isTest && (await this.bible.status()).version) {
      for (const range of services.flatMap(s => s.items.flatMap(it => bibleRanges({ item: it.item, detail: it.detail ?? '' })))) {
        const label = rangeLabel(range);
        if (!verses.has(label)) verses.set(label, findVerses(await this.bible.findChapters(range), range));
      }
    }

    const catalog = { readings: RESPONSIVE_READING_TEXT, hymnPages: HYMN_PAGES, creed: CREED };
    const template = worshipTemplate(job.templateId, job.colors);
    const logo = await this.loadLogo(church.logoUrl, `onchurch/worship-ppt/${job.churchId}/${job.id}/logo.png`);
    const hymnKey = (hymn: number, page: number) => `${HYMNAL_PREFIX}decrecendo-wide/${String(hymn).padStart(3, '0')}/${String(page).padStart(3, '0')}.png`;
    const imageCache = new Map<string, Promise<string>>();
    const loadImage = (key: string) => {
      if (!imageCache.has(key)) {
        imageCache.set(
          key,
          this.loadImage(key).catch(() => {
            const hymn = key.startsWith(HYMNAL_PREFIX) ? Number(key.split('/').at(-2)) : 0;
            throw new UserFacingError(hymn ? `새찬송가 ${hymn}장 악보를 불러오지 못했어요. 잠시 후 다시 올려 주세요.` : 'PPT에 넣을 그림을 불러오지 못했어요.');
          }),
        );
      }
      return imageCache.get(key)!;
    };

    const files: WorshipPptJobFile[] = [];
    const usedNames = new Set<string>();
    for (const [i, service] of services.entries()) {
      const serviceName = service.name.trim() || '예배';
      const items = service.items
        .filter(it => it.item.trim())
        .map(it => ({ ...it, blocks: findBlocks({ item: it.item, detail: it.detail ?? '' }, catalog, verses) }));
      const deck = buildWorshipDeck({
        churchName: church.name,
        serviceName,
        serviceDate: extraction.serviceDate ?? '',
        items,
        template,
        logo,
        hymnKey,
      });
      const buffer = await renderDeckPptx(deck, loadImage);
      let name = deckFileName(extraction.serviceDate ?? '', serviceName);
      if (usedNames.has(name)) name = name.replace(/\.pptx$/, ` (${i + 1}).pptx`);
      usedNames.add(name);
      const base = `onchurch/worship-ppt/${job.churchId}/${job.id}/${i + 1}`;
      const uploaded = await this.s3.uploadStream(buffer, PPTX_TYPE, `${base}.pptx`, undefined, ObjectCannedACL.private);
      const deckFile = await this.s3.uploadStream(Buffer.from(JSON.stringify(deck)), 'application/json', `${base}.json`, undefined, ObjectCannedACL.private);
      files.push({ name, key: uploaded!.key, slides: deck.slides.length, deckKey: deckFile!.key });
    }
    return files;
  }

  // 로고는 PPT 가 잘 여는 PNG 로 바꿔 담는다. 우리 저장소에 있는 로고만 읽고, 못 읽으면 로고 없이 만든다.
  // 작업 폴더에 PNG 로 저장해 슬라이드 데이터에서 키로 가리킨다.
  private async loadLogo(url: string | null, path: string): Promise<{ key: string; ratio: number } | null> {
    const key = url ? this.s3.keyOfUrl(url) : null;
    if (!key) return null;
    try {
      const { data, info } = await sharp(Buffer.from(await this.s3.readObject(key)))
        .resize({ width: 600, height: 600, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer({ resolveWithObject: true });
      const uploaded = await this.s3.uploadStream(data, 'image/png', path, undefined, ObjectCannedACL.private);
      return { key: uploaded!.key, ratio: info.width / info.height };
    } catch {
      return null;
    }
  }

  private async loadImage(key: string): Promise<string> {
    // 새찬송가 악보는 바뀌지 않으므로 메모리에 담아 두고 다시 쓴다.
    const cached = key.startsWith(HYMNAL_PREFIX) ? hymnalCache.get(key) : undefined;
    if (cached) {
      hymnalCache.delete(key);
      hymnalCache.set(key, cached);
      return cached;
    }
    const data = `data:image/png;base64,${Buffer.from(await this.s3.readObject(key)).toString('base64')}`;
    if (key.startsWith(HYMNAL_PREFIX)) {
      hymnalCache.set(key, data);
      hymnalCacheChars += data.length;
      for (const [oldKey, oldData] of hymnalCache) {
        if (hymnalCacheChars <= HYMNAL_CACHE_CHARS) break;
        hymnalCache.delete(oldKey);
        hymnalCacheChars -= oldData.length;
      }
    }
    return data;
  }

  private async readDeck(key: string): Promise<Deck> {
    return JSON.parse(Buffer.from(await this.s3.readObject(key)).toString('utf8')) as Deck;
  }

  private async findEditable(userId: number, jobId: number, index: number): Promise<{ job: WorshipPptJobRow; file: WorshipPptJobFile }> {
    const job = await this.findOwned(userId, jobId);
    const file = job.files[index];
    if (job.status !== 'done' || !file) throw new NotFoundException('PPT 파일을 찾을 수 없어요.');
    if (!file.deckKey) throw new BadRequestException('편집 기능이 생기기 전에 만든 PPT라 웹에서 고칠 수 없어요. 주보를 다시 올려 주세요.');
    return { job, file };
  }

  private async findOwned(userId: number, jobId: number): Promise<WorshipPptJobRow> {
    const { church } = await this.extract.getManagedChurch(userId);
    const job = await this.jobs.findById(jobId);
    if (!job || job.churchId !== church.id) throw new NotFoundException('PPT를 찾을 수 없어요.');
    return job;
  }

  private view(
    job: Pick<WorshipPptJobRow, 'id' | 'status' | 'bulletinName' | 'templateId' | 'files' | 'error' | 'createdAt' | 'updatedAt'>,
  ): WorshipPptJobView {
    const stale = (job.status === 'pending' || job.status === 'processing') && Date.now() - new Date(job.updatedAt).getTime() > STALE_MS;
    return {
      id: job.id,
      status: stale ? 'failed' : job.status,
      bulletinName: job.bulletinName,
      templateId: job.templateId,
      files: job.files.map(f => ({ name: f.name, slides: f.slides, editable: Boolean(f.deckKey) })),
      error: stale ? 'PPT를 만들지 못했어요. 다시 올려 주세요.' : job.error,
      createdAt: job.createdAt,
    };
  }
}

/** 사용자에게 그대로 보여 줄 실패 이유 */
class UserFacingError extends Error {}

// multer 는 한글 파일 이름을 latin1 로 읽어 깨뜨린다. 이미 바른 이름이면 그대로 둔다.
function decodeFileName(name: string): string {
  if (/[^\u0000-\u00ff]/.test(name)) return name;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(name, 'latin1'));
  } catch {
    return name;
  }
}

// 저장소 키 'prod/onchurch/worship-ppt/3/7/1.pptx' → 'prod/onchurch/worship-ppt/3/7/'
function jobPrefix(file: WorshipPptJobFile): string {
  return file.key.slice(0, file.key.lastIndexOf('/') + 1);
}

// uploadStream 이 환경 이름(prod/dev…)을 앞에 붙이므로, 같은 키에 덮어쓸 때는 떼고 넘긴다.
function stripEnv(key: string): string {
  return key.slice(key.indexOf('/') + 1);
}

function sniffType(buffer: Buffer): string {
  if (buffer[0] === 0x89 && buffer[1] === 0x50) return 'image/png';
  if (buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buffer.subarray(0, 4).toString('ascii') === '%PDF') return 'application/pdf';
  return 'image/jpeg';
}
