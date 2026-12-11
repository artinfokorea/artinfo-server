import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ObjectCannedACL } from '@aws-sdk/client-s3';
import { Queue } from 'bullmq';
import * as sharp from 'sharp';
import { AwsS3Service } from '@/aws/s3/aws-s3.service';
import { UploadFile } from '@/common/type/type';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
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
  buildWorshipPptx,
  deckFileName,
  DEFAULT_TEMPLATE_ID,
  findBlocks,
  rangeLabel,
  TEMPLATE_IDS,
  worshipTemplate,
} from '@/onchurch/worship-ppt/worship-deck';
import { WorshipOrderGptService } from '@/onchurch/worship-ppt/worship-order-gpt.service';

export const ONCHURCH_WORSHIP_PPT_QUEUE = 'onchurch-worship-ppt';
export type OnchurchWorshipPptQueueJob = { jobId: number };

const LIST_LIMIT = 30;
// 서버가 다시 켜지는 등으로 끝나지 못한 작업은 이 시간이 지나면 실패로 보여 준다.
const STALE_MS = 20 * 60 * 1000;
const HEX = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_COLORS = { main: '#1f3a5f', point: '#3b82c4' };

export type WorshipPptJobView = {
  id: number;
  status: 'pending' | 'processing' | 'done' | 'failed';
  bulletinName: string;
  templateId: string;
  files: { name: string; slides: number }[];
  error: string | null;
  createdAt: Date;
};

/** 주보를 올리면 서버에서 예배 순서를 읽고 PPT 까지 만든다. 화면을 닫아도 작업은 계속된다. */
@Injectable()
export class OnchurchWorshipPptJobUseCase {
  private readonly logger = new Logger(OnchurchWorshipPptJobUseCase.name);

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
    const job = await this.findOwned(userId, jobId);
    const file = job.files[index];
    if (job.status !== 'done' || !file) throw new NotFoundException('PPT 파일을 찾을 수 없어요.');
    return { url: await this.s3.presignGet(file.key, 300, file.name), name: file.name };
  }

  async delete(userId: number, jobId: number): Promise<void> {
    const job = await this.findOwned(userId, jobId);
    await this.jobs.delete(job.id);
    await this.s3.deleteKeys([...job.files.map(f => f.key), ...(job.bulletinKey ? [job.bulletinKey] : [])]);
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
    const church = await this.managerResolver.resolveManagedChurch(job.userId);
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
    const logo = await this.loadLogo(church.logoUrl);
    const hymnCache = new Map<string, Promise<string>>();
    const hymnSlide = (hymn: number, page: number) => {
      const key = `prod/onchurch/hymnal/decrecendo-wide/${String(hymn).padStart(3, '0')}/${String(page).padStart(3, '0')}.png`;
      if (!hymnCache.has(key)) {
        hymnCache.set(
          key,
          this.s3.readObject(key).then(
            bytes => `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`,
            () => {
              throw new UserFacingError(`새찬송가 ${hymn}장 악보를 불러오지 못했어요. 잠시 후 다시 올려 주세요.`);
            },
          ),
        );
      }
      return hymnCache.get(key)!;
    };

    const files: WorshipPptJobFile[] = [];
    const usedNames = new Set<string>();
    for (const [i, service] of services.entries()) {
      const serviceName = service.name.trim() || '예배';
      const items = service.items
        .filter(it => it.item.trim())
        .map(it => ({ ...it, blocks: findBlocks({ item: it.item, detail: it.detail ?? '' }, catalog, verses) }));
      const { buffer, slides } = await buildWorshipPptx({
        churchName: church.name,
        serviceName,
        serviceDate: extraction.serviceDate ?? '',
        items,
        template,
        logo,
        hymnSlide,
      });
      let name = deckFileName(extraction.serviceDate ?? '', serviceName);
      if (usedNames.has(name)) name = name.replace(/\.pptx$/, ` (${i + 1}).pptx`);
      usedNames.add(name);
      const uploaded = await this.s3.uploadStream(
        buffer,
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        `onchurch/worship-ppt/${job.churchId}/${job.id}/${i + 1}.pptx`,
        undefined,
        ObjectCannedACL.private,
      );
      files.push({ name, key: uploaded!.key, slides });
    }
    return files;
  }

  // 로고는 PPT 가 잘 여는 PNG 로 바꿔 담는다. 우리 저장소에 있는 로고만 읽고, 못 읽으면 로고 없이 만든다.
  private async loadLogo(url: string | null): Promise<{ data: string; ratio: number } | null> {
    const key = url ? this.s3.keyOfUrl(url) : null;
    if (!key) return null;
    try {
      const { data, info } = await sharp(Buffer.from(await this.s3.readObject(key)))
        .resize({ width: 600, height: 600, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer({ resolveWithObject: true });
      return { data: `data:image/png;base64,${data.toString('base64')}`, ratio: info.width / info.height };
    } catch {
      return null;
    }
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
      files: job.files.map(f => ({ name: f.name, slides: f.slides })),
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

function sniffType(buffer: Buffer): string {
  if (buffer[0] === 0x89 && buffer[1] === 0x50) return 'image/png';
  if (buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buffer.subarray(0, 4).toString('ascii') === '%PDF') return 'application/pdf';
  return 'image/jpeg';
}
