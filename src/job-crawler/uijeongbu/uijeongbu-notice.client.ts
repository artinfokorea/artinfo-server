import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { jobCrawlerConfig } from '../job-crawler.config';

@Injectable()
export class UijeongbuNoticeClient {
  private readonly http = axios.create({
    timeout: jobCrawlerConfig.httpTimeoutMs,
    headers: { 'User-Agent': jobCrawlerConfig.userAgent, 'Accept-Language': 'ko-KR,ko;q=0.9' },
    maxRedirects: 5,
  });

  async fetchHtml(url: string): Promise<string> {
    const response = await this.http.get<ArrayBuffer>(url, { responseType: 'arraybuffer' });
    return new TextDecoder('euc-kr').decode(response.data);
  }

  async download(url: string): Promise<Buffer> {
    const response = await this.http.get<ArrayBuffer>(url, { responseType: 'arraybuffer' });
    const buffer = Buffer.from(response.data);
    if (!buffer.length || String(response.headers['content-type']).includes('text/html')) {
      throw new Error(`의정부 공고 파일 다운로드 실패: ${url}`);
    }
    return buffer;
  }
}
