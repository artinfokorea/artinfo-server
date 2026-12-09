import { Injectable } from '@nestjs/common';
import axios, { AxiosInstance } from 'axios';
import { jobCrawlerConfig } from '../job-crawler.config';
import { NationalChorusNoticeRow } from './nationalchorus-notice.parser';

/** 테스트에서 가짜로 바꾸기 위한 국립합창단 공지사항 접근 경계 */
export interface NationalChorusNoticeGateway {
  fetchListPage(page: number): Promise<string>;
  fetchDetail(row: NationalChorusNoticeRow): Promise<string>;
  /** 본문 이미지 다운로드 (쿠키 불필요, Referer 는 예의상 보낸다) */
  download(url: string, referer: string): Promise<Buffer>;
}

/** 국립합창단 누리집 HTTP 클라이언트. 목록 /notice-2/?board_page=N, 상세 ?vid=, 본문 이미지 — 모두 GET */
@Injectable()
export class NationalChorusNoticeClient implements NationalChorusNoticeGateway {
  private readonly http: AxiosInstance = axios.create({
    timeout: jobCrawlerConfig.httpTimeoutMs,
    headers: { 'User-Agent': jobCrawlerConfig.userAgent, 'Accept-Language': 'ko-KR,ko;q=0.9' },
    maxRedirects: 5,
  });

  async fetchListPage(page: number): Promise<string> {
    const { origin, boardPath } = jobCrawlerConfig.nationalchorus;
    const res = await this.http.get<string>(`${origin}${boardPath}`, { params: { board_page: page }, responseType: 'text' });
    return res.data;
  }

  async fetchDetail(row: NationalChorusNoticeRow): Promise<string> {
    const res = await this.http.get<string>(row.url, { responseType: 'text' });
    return res.data;
  }

  async download(url: string, referer: string): Promise<Buffer> {
    const res = await this.http.get<ArrayBuffer>(url, { responseType: 'arraybuffer', headers: { Referer: referer } });
    const buffer = Buffer.from(res.data);
    const contentType = String(res.headers['content-type'] ?? '');
    if (buffer.length === 0 || contentType.includes('text/html')) {
      throw new Error(`다운로드 실패: ${url} (content-type ${contentType || '없음'}, ${buffer.length} bytes)`);
    }
    return buffer;
  }
}
