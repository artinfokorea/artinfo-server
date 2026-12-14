import { BadRequestException, Injectable } from '@nestjs/common';
import { lookup } from 'dns/promises';
import { isIP } from 'net';
import { isPrivateAddress } from '@/onchurch/site-import/site-page';

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const USER_AGENT = 'Mozilla/5.0 (compatible; everychurch-import/1.0; +https://everychurch.co.kr)';

export type FetchedPage = { url: string; html: string };

/** 사용자가 넣은 주소를 받아도 되는 주소로 맞춘다. 'church.kr' 처럼 넣으면 http:// 를 붙인다. */
export function normalizeSourceUrl(input: string): string {
  const raw = input.trim();
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new BadRequestException('홈페이지 주소를 확인해 주세요.');
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.') || url.username || url.password) {
    throw new BadRequestException('홈페이지 주소를 확인해 주세요.');
  }
  if (url.port && url.port !== '80' && url.port !== '443') throw new BadRequestException('홈페이지 주소를 확인해 주세요.');
  url.hash = '';
  return url.toString();
}

/**
 * 다른 교회 홈페이지를 읽는다. 내부망 주소로는 가지 않고(리다이렉트마다 다시 확인), 크기·시간을 제한한다.
 * 한국 옛 사이트가 많아 EUC-KR 등 문자 집합도 읽는다. 못 읽으면 null.
 */
@Injectable()
export class SiteFetcher {
  async fetchPage(startUrl: string): Promise<FetchedPage | null> {
    let url = startUrl;
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      if (!(await this.isPublic(url))) return null;
      let res: Response;
      try {
        res = await fetch(url, {
          redirect: 'manual',
          headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'ko-KR,ko;q=0.9' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        return null;
      }
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) return null;
        url = new URL(location, url).toString();
        continue;
      }
      if (!res.ok) return null;
      const type = (res.headers.get('content-type') ?? '').toLowerCase();
      if (type && !type.includes('html') && !type.includes('text/plain')) return null;
      const buffer = await this.readLimited(res);
      if (!buffer) return null;
      return { url, html: decodeHtml(buffer, type) };
    }
    return null;
  }

  /** http(s)·80/443 이고 이름이 공개 IP 로만 풀리면 true (내부망·메타데이터 주소 차단) */
  async isPublic(url: string): Promise<boolean> {
    try {
      const { hostname, protocol, port } = new URL(url);
      if (protocol !== 'http:' && protocol !== 'https:') return false;
      if (port && port !== '80' && port !== '443') return false;
      const host = hostname.replace(/^\[|\]$/g, '');
      if (isIP(host)) return !isPrivateAddress(host);
      const addresses = await lookup(host, { all: true });
      return addresses.length > 0 && addresses.every(a => !isPrivateAddress(a.address));
    } catch {
      return false;
    }
  }

  private async readLimited(res: Response): Promise<Buffer | null> {
    if (!res.body) return null;
    const chunks: Buffer[] = [];
    let total = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) {
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }
}

/** 헤더나 <meta> 의 charset 으로 글자를 푼다(없으면 UTF-8, 깨지면 EUC-KR 로 한 번 더). */
export function decodeHtml(buffer: Buffer, contentType: string): string {
  const head = buffer.subarray(0, 4096).toString('latin1');
  const declared = contentType.match(/charset=([\w-]+)/i)?.[1] ?? head.match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1] ?? null;
  const decode = (label: string, fatal: boolean) => new TextDecoder(label, { fatal }).decode(buffer);
  if (declared) {
    try {
      return decode(declared.toLowerCase(), false);
    } catch {
      // 모르는 이름이면 아래로
    }
  }
  try {
    return decode('utf-8', true);
  } catch {
    return decode('euc-kr', false);
  }
}
