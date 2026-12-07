import { Injectable, Logger } from '@nestjs/common';
import { jobCrawlerConfig } from '../job-crawler.config';
import { CrawlSummary, CrawledJob, JobSourceCrawler, SkippedNotice, emptySummary } from '../source/job-source';
import { JobSourceSupport, NoticeFile } from '../source/job-source.support';
import { readZipEntries } from '../source/zip-reader';
import { UijeongbuNoticeClient } from './uijeongbu-notice.client';
import {
  UijeongbuNoticeRow,
  parseUijeongbuNoticeDetail,
  parseUijeongbuNoticeList,
  uijeongbuRecruitingCompany,
} from './uijeongbu-notice.parser';

const { listUrl, maxListPages, address, addressDetail, imageUrl } = jobCrawlerConfig.uijeongbu;

function pickDocument<T extends { name: string; ext?: string }>(files: T[]): T | undefined {
  const candidates = files.filter(({ name, ext }) => {
    const isDocument = /^(hwp|hwpx|pdf)$/.test(ext ?? '');
    const isSupplement = /서식|지원서|원서|제출서류|악보|지정곡/.test(name.replace(/\s+/g, ''));
    return isDocument && !isSupplement;
  });
  return candidates.find(({ name }) => name.includes('공고')) ?? candidates[0];
}

@Injectable()
export class UijeongbuChoirJobCrawler implements JobSourceCrawler {
  readonly key = 'uijeongbu';
  readonly name = '의정부시립합창단·소년소녀합창단';
  private readonly logger = new Logger(UijeongbuChoirJobCrawler.name);

  constructor(private readonly client: UijeongbuNoticeClient, private readonly support: JobSourceSupport) {}

  async crawl(date: string): Promise<CrawlSummary> {
    const startedAt = Date.now();
    const rows = await this.collectRows(date);
    const summary = { ...emptySummary(this, date), scanned: rows.length };
    for (const row of rows) {
      const companyName = uijeongbuRecruitingCompany(row.title);
      if (!companyName) continue;
      summary.matched++;
      try {
        const result = await this.register(row, companyName, date);
        if ('reason' in result) summary.skipped.push(result);
        else summary.created.push(result);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.error(`의정부 공고 등록 실패: ${row.title} (${row.url}) — ${reason}`);
        summary.failed.push({ title: row.title, url: row.url, reason });
      }
    }
    summary.elapsedMs = Date.now() - startedAt;
    return summary;
  }

  private async collectRows(date: string): Promise<UijeongbuNoticeRow[]> {
    const rows = new Map<string, UijeongbuNoticeRow>();
    for (let page = 1; page <= maxListPages; page++) {
      const url = new URL(listUrl);
      url.searchParams.set('page', String(page));
      url.searchParams.set('page_start', String(Math.floor((page - 1) / 5) * 5 + 1));
      const pageRows = parseUijeongbuNoticeList(await this.client.fetchHtml(url.href));
      for (const row of pageRows) {
        if (row.registeredAt === date) rows.set(row.url, row);
      }
      if (!pageRows.length || pageRows.some(row => row.registeredAt < date)) break;
    }
    return [...rows.values()];
  }

  private async register(row: UijeongbuNoticeRow, companyName: string, date: string): Promise<CrawledJob | SkippedNotice> {
    const existing = await this.support.findRegisteredJobId(row.url);
    if (existing) return { title: row.title, url: row.url, reason: `이미 등록됨 (job ${existing})` };

    const detail = parseUijeongbuNoticeDetail(await this.client.fetchHtml(row.url));
    if (!detail.title) throw new Error('채용 공고 상세 제목을 읽을 수 없음');
    const direct = pickDocument(detail.attachments);
    let file: NoticeFile | undefined;
    const images: NoticeFile[] = [];
    if (direct) {
      file = { name: direct.name, buffer: await this.client.download(direct.url) };
    } else if (detail.images.length) {
      for (const image of detail.images) images.push({ name: image.name, buffer: await this.client.download(image.url) });
    } else {
      for (const attachment of detail.attachments.filter(item => item.ext === 'zip')) {
        const entries = readZipEntries(await this.client.download(attachment.url));
        const document = pickDocument(entries.map(entry => ({ name: entry.name, ext: entry.name.split('.').pop()?.toLowerCase(), entry })));
        if (!document) continue;
        file = { name: document.name, buffer: document.entry.data() };
        break;
      }
    }
    if (!file && !images.length) return { title: row.title, url: row.url, reason: '공고문 첨부나 본문 이미지가 없음' };

    return this.support.register({
      source: this.key,
      title: detail.title,
      url: row.url,
      bodyText: detail.bodyText,
      file,
      images,
      companyName,
      address,
      addressDetail,
      imageUrl,
      date,
    });
  }
}
