import { Injectable, Logger } from '@nestjs/common';
import { existsSync } from 'fs';
import type { Browser, HTTPRequest } from 'puppeteer-core';
import { FetchedPage, SiteFetcher } from '@/onchurch/site-import/site-fetcher';

const NAV_TIMEOUT_MS = 25_000;
const SETTLE_MS = 800;
const MAX_HTML_CHARS = 3 * 1024 * 1024;
const MAX_PAGES = 2;
// 화면을 그리는 데 필요 없는 것은 받지 않는다(빠르고, 남의 서버에 부담을 덜 준다).
const SKIP_TYPES = new Set(['image', 'media', 'font', 'stylesheet']);
const CANDIDATE_PATHS = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];

/** 크롬 실행 파일. 없으면 null — 그때는 JS 로 그리는 사이트를 읽지 못한다고 안내한다. */
export function chromiumPath(): string | null {
  const configured = process.env.SITE_IMPORT_CHROMIUM_PATH;
  if (configured) return existsSync(configured) ? configured : null;
  return CANDIDATE_PATHS.find(p => existsSync(p)) ?? null;
}

/**
 * HTML 에 내용이 없고 JS 로 화면을 그리는 사이트(SPA)인지. 링크가 거의 없고 스크립트가 있으면 그렇게 본다.
 */
export function looksScriptRendered(html: string, linkCount: number): boolean {
  if (linkCount >= 5) return false;
  if (!/<script\b/i.test(html)) return false;
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ');
  return body.replace(/\s+/g, ' ').trim().length < 2000;
}

/** 브라우저 하나를 열어 둔 채 여러 페이지를 그려 읽는 세션. 다 쓰면 close() 로 닫는다. */
export interface RenderSession {
  render(url: string): Promise<FetchedPage | null>;
  close(): Promise<void>;
}

/**
 * JS 로 화면을 그리는 사이트를 헤드리스 크롬으로 열어, 다 그려진 HTML 을 돌려준다.
 * 브라우저가 보내는 모든 요청(스크립트·API 포함)도 SiteFetcher 와 같은 규칙으로 내부망 주소를 막는다.
 */
@Injectable()
export class SiteRenderer {
  private readonly logger = new Logger(SiteRenderer.name);

  constructor(private readonly fetcher: SiteFetcher) {}

  available(): boolean {
    return chromiumPath() !== null;
  }

  async open(): Promise<RenderSession | null> {
    const executablePath = chromiumPath();
    if (!executablePath) return null;
    let browser: Browser;
    try {
      const { launch } = await import('puppeteer-core');
      browser = await launch({
        executablePath,
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--no-first-run',
          '--no-zygote',
          '--disable-extensions',
          '--disable-background-networking',
          '--disable-sync',
          '--mute-audio',
          // WebRTC 로 내부 주소에 닿지 않도록
          '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
          '--webrtc-ip-handling-policy=disable_non_proxied_udp',
        ],
      });
    } catch (e) {
      this.logger.warn(`크롬을 열지 못했어요: ${(e as Error).message}`);
      return null;
    }
    const context = await browser.createBrowserContext();
    const publicCache = new Map<string, Promise<boolean>>();
    const isPublic = (url: string) => {
      let key: string;
      try {
        const u = new URL(url);
        key = `${u.protocol}//${u.host}`;
      } catch {
        return Promise.resolve(false);
      }
      let hit = publicCache.get(key);
      if (!hit) {
        hit = this.fetcher.isPublic(url);
        publicCache.set(key, hit);
      }
      return hit;
    };

    let active = 0;
    const waiters: (() => void)[] = [];
    const acquire = async () => {
      if (active >= MAX_PAGES) await new Promise<void>(resolve => waiters.push(resolve));
      active++;
    };
    const release = () => {
      active--;
      waiters.shift()?.();
    };

    const render = async (url: string): Promise<FetchedPage | null> => {
      if (!(await isPublic(url))) return null;
      await acquire();
      const page = await context.newPage().catch(() => null);
      if (!page) {
        release();
        return null;
      }
      try {
        await page.setRequestInterception(true);
        page.on('request', (req: HTTPRequest) => {
          const reqUrl = req.url();
          if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) return void req.continue().catch(() => undefined);
          if (SKIP_TYPES.has(req.resourceType())) return void req.abort().catch(() => undefined);
          void isPublic(reqUrl).then(ok => (ok ? req.continue() : req.abort('blockedbyclient')).catch(() => undefined));
        });
        await page.setExtraHTTPHeaders({ 'Accept-Language': 'ko-KR,ko;q=0.9' });
        const response = await page.goto(url, { waitUntil: 'networkidle2', timeout: NAV_TIMEOUT_MS }).catch(() => null);
        if (response && response.status() >= 400) return null;
        // 네트워크가 조용해져도 그리기가 조금 늦는 사이트가 있어 잠깐 더 기다린다.
        await new Promise(resolve => setTimeout(resolve, SETTLE_MS));
        const finalUrl = page.url();
        if (!/^https?:/.test(finalUrl) || !(await isPublic(finalUrl))) return null;
        const html = await page.content();
        return { url: finalUrl, html: html.slice(0, MAX_HTML_CHARS) };
      } catch {
        return null;
      } finally {
        await page.close().catch(() => undefined);
        release();
      }
    };

    return {
      render,
      close: async () => {
        await browser.close().catch(() => undefined);
      },
    };
  }
}
