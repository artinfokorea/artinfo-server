import { importedPages } from '@/onchurch/site-import/site-import-pages';
import { Eta } from '@/onchurch/site-import/site-eta';
import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Queue } from 'bullmq';
import { createHash, randomBytes } from 'crypto';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { ImportImageCopier } from '@/onchurch/importer/import-image-copier';
import { OnchurchImportRepository } from '@/onchurch/importer/onchurch-import.repository';
import { SiteExtractError, SiteExtractor } from '@/onchurch/site-import/site-extractor';
import { normalizeSourceUrl } from '@/onchurch/site-import/site-fetcher';
import { SiteImportJobRow, SiteImportRepository, SiteImportStatus } from '@/onchurch/site-import/site-import.repository';
import { ExtractedPost, INFO_FIELDS, InfoField, SiteApplyRequest, SiteApplyResult, SiteExtraction } from '@/onchurch/site-import/site-import.types';

export const ONCHURCH_SITE_IMPORT_QUEUE = 'onchurch-site-import';
export type OnchurchSiteImportQueueJob = { jobId: number; kind: 'extract' | 'apply' };

export const DAILY_LIMIT = 5;
// 진행 상황이 이만큼 멈춰 있으면 서버가 다시 켜지는 등으로 끊긴 것으로 본다.
const STALE_SECONDS = 30 * 60;
// 적용 남은 시간 첫 어림(사진 복사가 있어 글 하나에 1초쯤). 몇 개 옮긴 뒤엔 실제 속도로 바뀐다.
const APPLY_GUESS_MS_PER_POST = 1000;
// 확인 화면은 본문 앞부분만 보여 주므로 화면에는 이만큼만 보낸다(글이 수천 개여도 응답이 무겁지 않게).
const VIEW_TEXT_CHARS = 120;

export type SiteImportJobView = {
  id: number;
  status: SiteImportStatus;
  sourceUrl: string;
  progress: string | null;
  error: string | null;
  result: SiteExtraction | null;
  /** 예전에 이미 옮긴 글 id(결과의 posts[].id) */
  importedPostIds: string[];
  applied: SiteApplyResult | null;
  createdAt: Date;
};

export const sourceKey = (url: string) => `site:${createHash('sha1').update(url).digest('hex')}`;

const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

/**
 * 교회 관리자: 기존 홈페이지 주소를 넣으면 내용을 뽑아 보여 주고(추출), 고른 것만 온교회에 넣는다(적용).
 * 둘 다 오래 걸려서 큐 작업으로 돌리고, 화면은 최근 작업을 다시 불러 진행 상황을 본다.
 */
@Injectable()
export class OnchurchSiteImportUseCase {
  private readonly logger = new Logger(OnchurchSiteImportUseCase.name);

  constructor(
    @InjectQueue(ONCHURCH_SITE_IMPORT_QUEUE) private readonly queue: Queue<OnchurchSiteImportQueueJob>,
    private readonly managerResolver: OnchurchChurchManagerResolver,
    private readonly jobs: SiteImportRepository,
    private readonly extractor: SiteExtractor,
    private readonly importRepository: OnchurchImportRepository,
    private readonly images: ImportImageCopier,
  ) {}

  async start(userId: number, rawUrl: string): Promise<SiteImportJobView> {
    const church = await this.managerResolver.resolveMasterChurch(userId);
    const sourceUrl = normalizeSourceUrl(rawUrl ?? '');
    const latest = await this.jobs.findLatest(church.id);
    if (latest && this.isRunning(latest)) throw new ConflictException('이미 가져오는 중이에요. 끝난 뒤에 다시 시도해 주세요.');
    if ((await this.jobs.countRecent(church.id)) >= DAILY_LIMIT) {
      throw new HttpException(`홈페이지 가져오기는 하루 ${DAILY_LIMIT}번까지 할 수 있어요. 내일 다시 시도해 주세요.`, HttpStatus.TOO_MANY_REQUESTS);
    }
    const job = await this.jobs.create(church.id, userId, sourceUrl);
    try {
      await this.queue.add('extract', { jobId: job.id, kind: 'extract' }, { removeOnComplete: true, removeOnFail: 100 });
    } catch (e) {
      await this.jobs.markFailed(job.id, '작업을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.');
      throw e;
    }
    return this.view(job, new Set());
  }

  async latest(userId: number): Promise<SiteImportJobView | null> {
    const church = await this.managerResolver.resolveMasterChurch(userId);
    const job = await this.jobs.findLatest(church.id);
    if (!job) return null;
    const keys = (job.result?.posts ?? []).map(p => sourceKey(p.url));
    return this.view(job, await this.jobs.importedKeys(church.id, keys));
  }

  async apply(userId: number, jobId: number, request: SiteApplyRequest): Promise<SiteImportJobView> {
    const church = await this.managerResolver.resolveMasterChurch(userId);
    const job = await this.jobs.findById(jobId);
    if (!job || job.churchId !== church.id) throw new NotFoundException('가져오기 작업을 찾을 수 없어요.');
    const info = (request.info ?? []).filter((f): f is InfoField => INFO_FIELDS.includes(f));
    const ids = new Set(job.result?.posts.map(p => p.id) ?? []);
    const postIds = [...new Set(request.postIds ?? [])].filter(id => ids.has(id));
    if (info.length === 0 && postIds.length === 0) throw new BadRequestException('옮길 내용을 하나 이상 골라 주세요.');
    if (!(await this.jobs.startApplying(job.id, { info, postIds }))) throw new ConflictException('지금은 적용할 수 없어요. 화면을 새로 고쳐 주세요.');
    try {
      await this.queue.add('apply', { jobId: job.id, kind: 'apply' }, { removeOnComplete: true, removeOnFail: 100 });
    } catch (e) {
      await this.jobs.markApplyFailed(job.id, '적용을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.');
      throw e;
    }
    return this.latest(userId) as Promise<SiteImportJobView>;
  }

  /** 큐 워커가 부른다. */
  async process(jobId: number, kind: 'extract' | 'apply'): Promise<void> {
    const job = await this.jobs.findById(jobId);
    if (!job) return;
    if (kind === 'extract' && job.status === 'extracting') await this.runExtract(job);
    if (kind === 'apply' && job.status === 'applying') await this.runApply(job);
  }

  private async runExtract(job: SiteImportJobRow): Promise<void> {
    try {
      const result = await this.extractor.extract(job.sourceUrl, message => this.jobs.setProgress(job.id, message));
      await this.jobs.markExtracted(job.id, result);
    } catch (e) {
      this.logger.warn(`홈페이지 가져오기 추출 실패 job=${job.id}: ${(e as Error).message}`);
      await this.jobs.markFailed(job.id, e instanceof SiteExtractError ? e.message : '홈페이지를 읽다가 문제가 생겼어요. 잠시 후 다시 시도해 주세요.');
    }
  }

  private async runApply(job: SiteImportJobRow): Promise<void> {
    const request = job.applyRequest ?? { info: [], postIds: [] };
    const result = job.result;
    const outcome: SiteApplyResult = { info: [], sermons: 0, notices: 0, galleries: 0, skipped: 0, failed: 0, errors: [] };
    if (!result) return this.jobs.markApplyFailed(job.id, '가져온 내용이 없어요. 다시 가져와 주세요.');
    try {
      await this.applyInfo(job.churchId, result, request.info, outcome);
      const posts = request.postIds.map(id => result.posts.find(p => p.id === id)).filter((p): p is ExtractedPost => !!p);
      const church = await this.importRepository.findChurch(job.churchId);
      if (!church) return this.jobs.markApplyFailed(job.id, '교회를 찾을 수 없어요.');
      const eta = new Eta(posts.length, APPLY_GUESS_MS_PER_POST);
      for (const [i, post] of posts.entries()) {
        if (i % 5 === 0) await this.jobs.setProgress(job.id, `글 옮기는 중 ${i + 1}/${posts.length} · ${eta.text(i)}`);
        const key = sourceKey(post.url);
        if (await this.importRepository.isImported(job.churchId, key)) {
          outcome.skipped += 1;
          continue;
        }
        try {
          const targetId = await this.applyPost(job.churchId, result, post);
          if (targetId === null) {
            outcome.skipped += 1;
            continue;
          }
          await this.importRepository.markImported(job.churchId, key, post.type, targetId);
          if (post.type === 'sermon') outcome.sermons += 1;
          else if (post.type === 'notice') outcome.notices += 1;
          else outcome.galleries += 1;
        } catch (e) {
          outcome.failed += 1;
          if (outcome.errors.length < 20) outcome.errors.push(`${post.title}: ${(e as Error).message}`);
        }
      }
      // 들어간 내용이 있는 페이지는 공개 사이트에서 바로 보이게 켜고 추천(베스트) 디자인으로 맞춘다.
      const opened = importedPages(outcome);
      try {
        await this.jobs.openPages(job.churchId, opened.pages, opened.sections);
      } catch (e) {
        this.logger.warn(`홈페이지 가져오기 페이지 켜기 실패 job=${job.id}: ${(e as Error).message}`);
      }
      await this.jobs.markApplied(job.id, outcome);
    } catch (e) {
      this.logger.error(`홈페이지 가져오기 적용 실패 job=${job.id}: ${(e as Error).message}`);
      await this.jobs.markApplyFailed(job.id, '적용하다가 문제가 생겼어요. 다시 시도해 주세요.');
    }
  }

  private async applyInfo(churchId: number, result: SiteExtraction, fields: InfoField[], outcome: SiteApplyResult): Promise<void> {
    const info = result.info;
    const contact: { address?: string; phone?: string; email?: string; tagline?: string } = {};
    for (const f of ['address', 'phone', 'email', 'tagline'] as const) {
      if (fields.includes(f) && info[f]) {
        contact[f] = info[f]!;
        outcome.info.push(f);
      }
    }
    await this.jobs.updateChurchContact(churchId, contact);
    if (fields.includes('pastor') && info.pastorName) {
      await this.jobs.upsertPastor(churchId, info.pastorName, info.pastorGreeting);
      outcome.info.push('pastor');
    }
    if (fields.includes('worships') && info.worships.length > 0) {
      await this.jobs.appendWorships(churchId, info.worships);
      outcome.info.push('worships');
    }
    const visions = info.visions ?? [];
    if (fields.includes('vision') && visions.length > 0) {
      await this.jobs.appendRows(
        'onchurch_visions',
        churchId,
        ['ko'],
        visions.map(v => ({ ko: v.title, description: v.description })),
      );
      outcome.info.push('vision');
    }
    const histories = info.histories ?? [];
    if (fields.includes('history') && histories.length > 0) {
      await this.jobs.appendRows(
        'onchurch_histories',
        churchId,
        ['year', 'title'],
        histories.map(h => ({ year: h.year, title: h.title, description: h.description })),
      );
      outcome.info.push('history');
    }
    const staffs = info.staffs ?? [];
    if (fields.includes('staff') && staffs.length > 0) {
      await this.jobs.appendRows(
        'onchurch_staffs',
        churchId,
        ['name'],
        staffs.map(s => ({ name: s.name, role: s.role })),
      );
      outcome.info.push('staff');
    }
    const transportations = info.transportations ?? [];
    if (fields.includes('directions') && transportations.length > 0) {
      await this.jobs.appendRows(
        'onchurch_transportations',
        churchId,
        ['title'],
        transportations.map(t => ({ icon: transportIcon(t.tag), tag: t.tag, title: t.title, description: t.description })),
      );
      outcome.info.push('directions');
    }
    const banners = info.banners ?? [];
    if (fields.includes('banners') && banners.length > 0) {
      // 배너 사진은 우리 저장소로 복사해서 쓴다. 같은 사진을 두 번 넣지 않도록 원본 주소로 기록한다.
      const rows: Record<string, string | null>[] = [];
      const keys: string[] = [];
      for (const url of banners) {
        const key = sourceKey(url);
        if (await this.importRepository.isImported(churchId, key)) continue;
        const location = await this.images.copy(url, churchId);
        if (!location) continue;
        rows.push({ title: info.name ?? '', image_url: location });
        keys.push(key);
      }
      if (rows.length > 0) {
        await this.jobs.appendRows('onchurch_banners', churchId, ['image_url'], rows);
        for (const key of keys) await this.importRepository.markImported(churchId, key, 'banner', 0);
        outcome.info.push('banners');
      }
    }
  }

  /** 만든 글 id. 옮길 게 없으면(사진을 하나도 못 옮긴 사진 글) null. */
  private async applyPost(churchId: number, result: SiteExtraction, post: ExtractedPost): Promise<number | null> {
    const date = post.date ?? today();
    const createdAt = `${date}T00:00:00Z`;
    if (post.type === 'sermon') {
      const seriesId = await this.importRepository.findOrCreateSermonSeries(churchId, post.board);
      return this.importRepository.insertSermon({
        churchId,
        seriesId,
        title: post.title,
        pastor: result.info.pastorName,
        date,
        videoUrl: post.videoUrl,
        summary: post.text,
        createdAt,
      });
    }
    const copied: string[] = [];
    for (const url of post.images) {
      const location = await this.images.copy(url, churchId);
      if (location) copied.push(location);
    }
    if (post.type === 'notice') {
      await this.importRepository.ensureNoticeCategory(churchId, post.board);
      return this.importRepository.insertNotice({
        churchId,
        category: post.board,
        title: post.title,
        content: post.text,
        imageUrls: copied,
        attachments: [],
        publishedAt: createdAt,
      });
    }
    if (copied.length === 0) return null;
    const categoryId = await this.importRepository.findOrCreateGalleryCategory(churchId, post.board);
    const batchId = randomBytes(8).toString('hex');
    const ids = await this.importRepository.insertGalleryItems(
      copied.map((photoUrl, i) => ({ churchId, categoryId, batchId, title: post.title, date, photoUrl, sortOrder: i, createdAt })),
    );
    return ids[0];
  }

  private isRunning(job: SiteImportJobRow): boolean {
    return (job.status === 'extracting' || job.status === 'applying') && job.idleSeconds < STALE_SECONDS;
  }

  private view(job: SiteImportJobRow, imported: Set<string>): SiteImportJobView {
    let status = job.status;
    let error = job.error;
    // 서버가 다시 켜지는 등으로 멈춘 작업
    if (job.status === 'extracting' && !this.isRunning(job)) {
      status = 'failed';
      error = '가져오다가 멈췄어요. 다시 시도해 주세요.';
    } else if (job.status === 'applying' && !this.isRunning(job)) {
      status = 'extracted';
      error = '적용하다가 멈췄어요. 다시 적용해 주세요(이미 옮긴 글은 겹치지 않아요).';
    }
    return {
      id: job.id,
      status,
      sourceUrl: job.sourceUrl,
      progress: status === job.status ? job.progress : null,
      error,
      result: job.result ? { ...job.result, posts: job.result.posts.map(p => ({ ...p, text: p.text ? p.text.slice(0, VIEW_TEXT_CHARS) : null })) } : null,
      importedPostIds: (job.result?.posts ?? []).filter(p => imported.has(sourceKey(p.url))).map(p => p.id),
      applied: job.applied,
      createdAt: job.createdAt,
    };
  }
}

/** 교통편 종류 → 찾아오시는 길 화면의 아이콘(이모지) */
export function transportIcon(tag: string): string | null {
  if (/지하철|전철|역/.test(tag)) return '🚇';
  if (/버스/.test(tag)) return '🚌';
  if (/자가용|자동차|주차|차량/.test(tag)) return '🚗';
  if (/기차|KTX|SRT/i.test(tag)) return '🚆';
  if (/도보|걸어/.test(tag)) return '🚶';
  return null;
}
