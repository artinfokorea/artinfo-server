import { Injectable } from '@nestjs/common';
import axios, { AxiosInstance } from 'axios';
import { jobCrawlerConfig } from '../job-crawler.config';
import { GongjuAttachment, gongjuDetailUrl } from './gongju-notice.parser';

/** 테스트에서 가짜로 바꾸기 위한 공주시충남교향악단 공지사항 게시판 접근 경계 */
export interface GongjuNoticeGateway {
  fetchListPage(page: number): Promise<string>;
  fetchDetail(id: string): Promise<string>;
  downloadAttachment(attachment: GongjuAttachment): Promise<Buffer>;
}

/**
 * 공주시 누리집(eGov 게시판) HTTP 클라이언트.
 * 목록 {boardPath}/list.do?pageIndex=N, 상세 {boardPath}/view.do?nttId=, 첨부 /cmm/fms/FileDown.do (모두 GET).
 */
@Injectable()
export class GongjuNoticeClient implements GongjuNoticeGateway {
  private readonly http: AxiosInstance;

  constructor() {
    this.http = axios.create({
      timeout: jobCrawlerConfig.httpTimeoutMs,
      headers: { 'User-Agent': jobCrawlerConfig.gongju.userAgent, 'Accept-Language': 'ko-KR,ko;q=0.9' },
      maxRedirects: 5,
    });
  }

  async fetchListPage(page: number): Promise<string> {
    const { origin, boardPath } = jobCrawlerConfig.gongju;
    const res = await this.http.get<string>(`${origin}${boardPath}/list.do`, { params: { pageIndex: page }, responseType: 'text' });
    return res.data;
  }

  async fetchDetail(id: string): Promise<string> {
    const { origin, boardPath } = jobCrawlerConfig.gongju;
    const res = await this.http.get<string>(gongjuDetailUrl(id, origin, boardPath), { responseType: 'text' });
    return res.data;
  }

  async downloadAttachment(attachment: GongjuAttachment): Promise<Buffer> {
    const res = await this.http.get<ArrayBuffer>(attachment.url, { responseType: 'arraybuffer' });
    const buffer = Buffer.from(res.data);
    const contentType = String(res.headers['content-type'] ?? '');
    if (buffer.length === 0 || contentType.includes('text/html')) {
      throw new Error(`첨부파일 다운로드 실패: ${attachment.name} (content-type ${contentType || '없음'}, ${buffer.length} bytes)`);
    }
    return buffer;
  }
}
