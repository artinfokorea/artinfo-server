import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { jobCrawlerConfig } from '../job-crawler.config';
import { CrawlSummary, CrawledJob, JobSourceCrawler, SkippedNotice, emptySummary } from '../source/job-source';
import { JobSourceSupport, NoticeFile } from '../source/job-source.support';
import { NationalChorusNoticeClient, NationalChorusNoticeGateway } from './nationalchorus-notice.client';
import {
  NationalChorusNoticeRow,
  isNationalChorusRecruitment,
  parseNationalChorusNoticeDetail,
  parseNationalChorusNoticeList,
} from './nationalchorus-notice.parser';

export const NATIONALCHORUS_NOTICE_GATEWAY = 'NATIONALCHORUS_NOTICE_GATEWAY';

/**
 * 국립합창단 공지사항에서 그날 올라온 단원·부지휘자·반주자 모집 공고를 찾아 등록한다.
 * 공고문은 본문 이미지로 올라오므로 그것을 받아 넘기고, 등록(WebP 변환 · S3 · 전공 · 채용 생성)은 JobSourceSupport 가 맡는다.
 */
@Injectable()
export class NationalChorusJobCrawler implements JobSourceCrawler {
  readonly key = 'nationalchorus';
  readonly name = '국립합창단';
  private readonly logger = new Logger(NationalChorusJobCrawler.name);
  private readonly gateway: NationalChorusNoticeGateway;

  constructor(
    client: NationalChorusNoticeClient,
    private readonly support: JobSourceSupport,
    @Optional() @Inject(NATIONALCHORUS_NOTICE_GATEWAY) gateway?: NationalChorusNoticeGateway,
  ) {
    this.gateway = gateway ?? client;
  }

  async crawl(date: string): Promise<CrawlSummary> {
    const startedAt = Date.now();
    const rows = await this.collectRows(date);
    const matched = rows.filter(row => isNationalChorusRecruitment(row.title));
    const summary = { ...emptySummary(this, date), scanned: rows.length, matched: matched.length };
    this.logger.log(`국립합창단 공고 ${date}: ${rows.length}건 중 ${matched.length}건 대상`);

    for (const row of matched) {
      try {
        const outcome = await this.register(row, date);
        if ('reason' in outcome) summary.skipped.push(outcome);
        else summary.created.push(outcome);
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        this.logger.error(`국립합창단 공고 등록 실패: ${row.title} (${row.url}) — ${error}`);
        summary.failed.push({ title: row.title, url: row.url, reason: error });
      }
    }
    summary.elapsedMs = Date.now() - startedAt;
    return summary;
  }

  /** 등록일 내림차순 목록을 날짜가 지날 때까지 넘기며 그날 행만 모은다. 고정 글은 날짜가 맞으면 담되 멈춤 판정에서는 뺀다 */
  private async collectRows(date: string): Promise<NationalChorusNoticeRow[]> {
    const rows = new Map<string, NationalChorusNoticeRow>();
    for (let page = 1; page <= jobCrawlerConfig.nationalchorus.maxListPages; page++) {
      const pageRows = parseNationalChorusNoticeList(await this.gateway.fetchListPage(page));
      const ordinary = pageRows.filter(r => !r.pinned);
      pageRows.filter(r => r.registeredAt === date).forEach(r => rows.has(r.id) || rows.set(r.id, r));
      if (ordinary.length === 0 || ordinary.some(r => r.registeredAt < date)) break;
    }
    return [...rows.values()];
  }

  private async register(row: NationalChorusNoticeRow, date: string): Promise<CrawledJob | SkippedNotice> {
    const existingJobId = await this.support.findRegisteredJobId(row.url);
    if (existingJobId) return { title: row.title, url: row.url, reason: `이미 등록됨 (job ${existingJobId})` };

    const detail = parseNationalChorusNoticeDetail(await this.gateway.fetchDetail(row));
    if (detail.images.length === 0) {
      return { title: row.title, url: row.url, reason: `공고문 이미지가 없음 (첨부 ${detail.attachments.length}개)` };
    }
    const images: NoticeFile[] = [];
    for (const image of detail.images) images.push({ name: image.name, buffer: await this.gateway.download(image.url, row.url) });

    const { companyName, address, addressDetail, imageUrl } = jobCrawlerConfig.nationalchorus;
    return this.support.register({
      source: this.key,
      title: detail.title || row.title,
      url: row.url,
      bodyText: detail.bodyText,
      images,
      companyName,
      address,
      addressDetail,
      imageUrl,
      date,
    });
  }
}
