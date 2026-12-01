import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { jobCrawlerConfig } from '../job-crawler.config';
import { CrawlSummary, CrawledJob, JobSourceCrawler, SkippedNotice, emptySummary } from '../source/job-source';
import { JobSourceSupport } from '../source/job-source.support';
import { isRecruitmentTitle } from '../source/title-filter';
import { GongjuNoticeClient, GongjuNoticeGateway } from './gongju-notice.client';
import { GongjuNoticeRow, parseGongjuNoticeDetail, parseGongjuNoticeList, pickGongjuNoticeAttachment } from './gongju-notice.parser';

export const GONGJU_NOTICE_GATEWAY = 'GONGJU_NOTICE_GATEWAY';

/**
 * 공주시충남교향악단 공지사항에서 그날 올라온 "충남교향악단 … 모집/채용" 공고를 찾아 공고문(대개 PDF) 을 내려받고
 * JobSourceSupport 로 등록한다 (WebP 변환 · S3 · 전공 · 채용 생성은 공통).
 */
@Injectable()
export class GongjuPhilharmonicJobCrawler implements JobSourceCrawler {
  readonly key = 'gongju';
  readonly name = '충남교향악단';
  private readonly logger = new Logger(GongjuPhilharmonicJobCrawler.name);
  private readonly gateway: GongjuNoticeGateway;

  constructor(
    client: GongjuNoticeClient,
    private readonly support: JobSourceSupport,
    @Optional() @Inject(GONGJU_NOTICE_GATEWAY) gateway?: GongjuNoticeGateway,
  ) {
    this.gateway = gateway ?? client;
  }

  async crawl(date: string): Promise<CrawlSummary> {
    const startedAt = Date.now();
    const rows = await this.collectRows(date);
    const { titleKeywords, excludedTitleKeywords } = jobCrawlerConfig.gongju;
    const matched = rows.filter(row => isRecruitmentTitle(row.title, titleKeywords, excludedTitleKeywords));
    const summary = { ...emptySummary(this, date), scanned: rows.length, matched: matched.length };
    this.logger.log(`공주 공고 ${date}: ${rows.length}건 중 ${matched.length}건 대상`);

    for (const row of matched) {
      try {
        const outcome = await this.register(row, date);
        if ('reason' in outcome) summary.skipped.push(outcome);
        else summary.created.push(outcome);
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        this.logger.error(`공주 공고 등록 실패: ${row.title} (${row.url}) — ${error}`);
        summary.failed.push({ title: row.title, url: row.url, reason: error });
      }
    }
    summary.elapsedMs = Date.now() - startedAt;
    return summary;
  }

  /** 등록일 내림차순 목록을 날짜가 지날 때까지 넘기며 그날 행만 모은다 (고정 공지가 있으면 멈춤 판정에서 뺀다) */
  private async collectRows(date: string): Promise<GongjuNoticeRow[]> {
    const rows = new Map<string, GongjuNoticeRow>();
    const { origin, boardPath, maxListPages } = jobCrawlerConfig.gongju;
    for (let page = 1; page <= maxListPages; page++) {
      const pageRows = parseGongjuNoticeList(await this.gateway.fetchListPage(page), origin, boardPath);
      const ordinary = pageRows.filter(r => !r.pinned);
      pageRows.filter(r => r.registeredAt === date).forEach(r => rows.has(r.id) || rows.set(r.id, r));
      if (ordinary.length === 0 || ordinary.some(r => r.registeredAt < date)) break;
    }
    return [...rows.values()];
  }

  private async register(row: GongjuNoticeRow, date: string): Promise<CrawledJob | SkippedNotice> {
    const existingJobId = await this.support.findRegisteredJobId(row.url);
    if (existingJobId) return { title: row.title, url: row.url, reason: `이미 등록됨 (job ${existingJobId})` };

    const detail = parseGongjuNoticeDetail(await this.gateway.fetchDetail(row.id), jobCrawlerConfig.gongju.origin);
    const attachment = pickGongjuNoticeAttachment(detail.attachments);
    if (!attachment) return { title: row.title, url: row.url, reason: `공고문 첨부가 없음 (첨부 ${detail.attachments.length}개)` };

    const buffer = await this.gateway.downloadAttachment(attachment);
    const { companyName, address, addressDetail, imageUrl, imageFile } = jobCrawlerConfig.gongju;
    return this.support.register({
      source: this.key,
      title: detail.title || row.title,
      url: row.url,
      bodyText: detail.bodyText,
      file: { name: attachment.name, buffer },
      companyName,
      address,
      addressDetail,
      imageUrl: imageUrl || (await this.support.logoUrl(this.key, imageFile)),
      date,
    });
  }
}
