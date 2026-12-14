import { Injectable } from '@nestjs/common';
import { FetchedPage, SiteFetcher } from '@/onchurch/site-import/site-fetcher';
import { Eta } from '@/onchurch/site-import/site-eta';
import { BoardEntry, entriesByShape, linkShape, pageUrlTemplate } from '@/onchurch/site-import/site-board';
import { looksScriptRendered, RenderSession, SiteRenderer } from '@/onchurch/site-import/site-renderer';
import { INFO_PROMPT, LIST_PROMPT, PLAN_PROMPT, SiteImportGptService } from '@/onchurch/site-import/site-import-gpt.service';
import {
  extractFrames,
  extractHomeImages,
  extractImages,
  extractLinks,
  extractYoutube,
  normalizeDate,
  PageLink,
  pageText,
  pageTitle,
  stripChrome,
} from '@/onchurch/site-import/site-page';
import {
  ExtractedBoard,
  ExtractedHistory,
  ExtractedInfo,
  ExtractedPost,
  ExtractedStaff,
  ExtractedTransportation,
  ExtractedVision,
  ExtractedWorship,
  SiteBoardType,
  SiteExtraction,
} from '@/onchurch/site-import/site-import.types';

const MAX_PLAN_LINKS = 200;
const MAX_INFO_PAGES = 8;
const MAX_BANNERS = 5;
const MAX_BOARDS = 6;
// 처음 옮길 땐 보통 전부 옮기고 싶어 하므로 게시판 글을 끝까지 읽는다. 아래는 비정상 사이트를 막는 안전 한도.
const MAX_LIST_PAGES = 100;
export const MAX_POSTS_PER_BOARD = 1000;
const MAX_TOTAL_POSTS = 3000;
const MAX_POST_TEXT = 5000;
const MAX_POST_IMAGES = 30;
const FETCH_CONCURRENCY = 4;
// 남은 시간 첫 어림(글 하나 읽는 데 드는 평균 시간, 동시에 읽는 것을 감안). 몇 개 읽은 뒤엔 실제 속도로 바뀐다.
const GUESS_MS_PER_POST = { fetch: 400, render: 1800 };
const BOARD_TYPES: SiteBoardType[] = ['sermon', 'notice', 'gallery'];
const ID_PREFIX: Record<SiteBoardType, string> = { sermon: 's', notice: 'n', gallery: 'g' };
const TYPE_LABEL: Record<SiteBoardType, string> = { sermon: '설교', notice: '교회소식', gallery: '사진' };

export class SiteExtractError extends Error {}

type Page = { url: string; html: string; text: string; links: PageLink[] };
/** 페이지를 읽는 방법. 보통 사이트는 HTML 을 바로 받고, JS 로 그리는 사이트는 크롬으로 그려서 읽는다. */
type Loader = (url: string) => Promise<FetchedPage | null>;
type Opened = { home: Page; load: Loader; rendered: boolean };

const numbered = (links: PageLink[]) => links.map((l, i) => `${i + 1}. ${l.text || '(글자 없음)'} | ${l.url}`).join('\n');
const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
/** AI 가 준 링크 번호(1부터) → 목록의 링크. 범위를 벗어나면 null */
const pick = (links: PageLink[], v: unknown): PageLink | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= links.length ? links[v - 1] : null;

/**
 * 기존 교회 홈페이지를 둘러보고 옮길 내용을 뽑는다.
 * AI 는 메뉴 분석·기본 정보·글 목록 읽기에만 쓰고, 글 본문은 사이트 공통 부분(메뉴·꼬리말)을 걷어 내는 방식으로 뽑는다.
 */
@Injectable()
export class SiteExtractor {
  constructor(
    private readonly fetcher: SiteFetcher,
    private readonly gpt: SiteImportGptService,
    private readonly renderer: SiteRenderer,
  ) {}

  async extract(sourceUrl: string, progress: (message: string) => Promise<void>): Promise<SiteExtraction> {
    let session: RenderSession | null = null;
    try {
      await progress('홈페이지 여는 중');
      const opened = await this.openHome(sourceUrl, async () => {
        await progress('화면을 그려서 읽는 중');
        session = session ?? (await this.renderer.open());
        return session;
      });
      return await this.extractFrom(sourceUrl, opened, progress);
    } finally {
      await (session as RenderSession | null)?.close();
    }
  }

  private async extractFrom(sourceUrl: string, opened: Opened, progress: (message: string) => Promise<void>): Promise<SiteExtraction> {
    const { home, load } = opened;
    const warnings: string[] = [];
    if (home.links.length === 0) throw new SiteExtractError('홈페이지 메뉴를 찾지 못했어요. 주소를 확인해 주세요.');

    await progress('메뉴 살펴보는 중');
    const planLinks = home.links.slice(0, MAX_PLAN_LINKS);
    const homeImages = extractHomeImages(home.html, home.url);
    const plan = await this.gpt.json(
      PLAN_PROMPT,
      `홈 화면 글:\n${home.text.slice(0, 3000)}\n\n링크 목록:\n${numbered(planLinks)}\n\n홈 사진 목록:\n${numbered(homeImages) || '(없음)'}`,
    );
    if (!plan) throw new SiteExtractError('홈페이지 구조를 읽지 못했어요. 잠시 후 다시 시도해 주세요.');

    const infoLinks = (Array.isArray(plan['infoLinks']) ? plan['infoLinks'] : [])
      .map(v => pick(planLinks, v))
      .filter((l): l is PageLink => !!l)
      .slice(0, MAX_INFO_PAGES);
    const boards: { type: SiteBoardType; name: string; url: string }[] = [];
    for (const b of Array.isArray(plan['boards']) ? plan['boards'] : []) {
      const o = (b ?? {}) as Record<string, unknown>;
      const link = pick(planLinks, o['link']);
      const type = BOARD_TYPES.find(t => t === o['type']);
      if (!link || !type || boards.some(x => x.url === link.url)) continue;
      if (boards.filter(x => x.type === type).length >= 2) continue;
      boards.push({ type, name: str(o['name'], 40) ?? (link.text.slice(0, 40) || TYPE_LABEL[type]), url: link.url });
    }

    // 메뉴로 고른 페이지(소개·게시판)와 홈은 글이 아니다.
    const notPosts = new Set([home.url, sourceUrl, ...infoLinks.map(l => l.url), ...boards.map(b => b.url)]);

    await progress('교회 기본 정보 찾는 중');
    const info = await this.readInfo(home, infoLinks, load);
    if (!info) warnings.push('교회 기본 정보를 읽지 못했어요.');
    const banners = (Array.isArray(plan['banners']) ? plan['banners'] : [])
      .map(v => pick(homeImages, v)?.url)
      .filter((u): u is string => !!u)
      .filter((u, i, all) => all.indexOf(u) === i)
      .slice(0, MAX_BANNERS);
    if (info) info.banners = banners;

    // 1) 게시판마다 글 목록을 끝까지 읽어 글 수를 먼저 안다 → 남은 시간을 어림할 수 있다.
    const listed: { board: (typeof boards)[number]; entries: BoardEntry[] }[] = [];
    let found = 0;
    for (const [i, board] of boards.slice(0, MAX_BOARDS).entries()) {
      const label = `${board.name} 게시판 (${i + 1}/${Math.min(boards.length, MAX_BOARDS)})`;
      const room = MAX_TOTAL_POSTS - found;
      if (room <= 0) {
        warnings.push(`글이 너무 많아 ${board.name} 게시판은 가져오지 못했어요. 한 번에 ${MAX_TOTAL_POSTS}개까지 가져와요.`);
        continue;
      }
      const limit = Math.min(room, MAX_POSTS_PER_BOARD);
      const entries = await this.listBoard(board.url, board.name, board.type, notPosts, load, limit, (page, count) =>
        progress(`${label} 글 목록 확인 중 · ${page}쪽 · 지금까지 ${found + count}개`),
      );
      if (entries.length === 0) {
        warnings.push(`${board.name} 게시판에서 글을 찾지 못했어요.`);
        continue;
      }
      if (entries.length >= limit) warnings.push(`${board.name} 게시판은 최근 글 ${limit}개까지만 가져왔어요.`);
      found += entries.length;
      listed.push({ board, entries });
    }

    // 2) 찾은 글을 모두 읽는다. 진행 상황에 남은 시간을 붙인다.
    const posts: ExtractedPost[] = [];
    const extractedBoards: ExtractedBoard[] = [];
    const counters: Record<SiteBoardType, number> = { sermon: 0, notice: 0, gallery: 0 };
    const eta = new Eta(found, opened.rendered ? GUESS_MS_PER_POST.render : GUESS_MS_PER_POST.fetch);
    let read = 0;
    if (found > 0) await progress(`글 ${found}개를 찾았어요 · 읽는 중 0/${found} · ${eta.text(0)}`);
    for (const { board, entries } of listed) {
      const raws = await this.mapLimit(entries, FETCH_CONCURRENCY, async entry => {
        const page = await load(entry.url);
        read += 1;
        if (read % 5 === 0) await progress(`${board.name} 글 읽는 중 · ${read}/${found} · ${eta.text(read)}`);
        if (!page) return null;
        return {
          entry,
          title: entry.title || pageTitle(page.html),
          text: pageText(page.html),
          images: extractImages(page.html, page.url),
          videoUrl: extractYoutube(page.html),
        };
      });
      const ok = raws.filter((r): r is NonNullable<typeof r> => !!r);
      const failed = raws.length - ok.length;
      if (failed > 0) warnings.push(`${board.name} 게시판 글 ${failed}개는 열지 못했어요.`);
      const cleaned = stripChrome(ok, { text: home.text, images: extractImages(home.html, home.url) });
      ok.forEach((r, k) => {
        const text = cleaned[k].text.replace(r.title, '').trim();
        counters[board.type] += 1;
        posts.push({
          id: `${ID_PREFIX[board.type]}${counters[board.type]}`,
          type: board.type,
          board: board.name,
          title: r.title.slice(0, 200) || '(제목 없음)',
          date: r.entry.date,
          url: r.entry.url,
          text: text ? text.slice(0, MAX_POST_TEXT) : null,
          videoUrl: r.videoUrl,
          images: cleaned[k].images.slice(0, MAX_POST_IMAGES),
        });
      });
      extractedBoards.push({ type: board.type, name: board.name, url: board.url, count: ok.length });
    }
    if (boards.length === 0) warnings.push('설교·교회소식·사진 게시판을 찾지 못했어요.');

    return {
      sourceUrl,
      info: info ?? { name: null, address: null, phone: null, email: null, pastorName: null, pastorGreeting: null, worships: [] },
      boards: extractedBoards,
      posts,
      warnings,
    };
  }

  /**
   * 홈 화면과 이후 페이지를 읽을 방법을 정한다.
   * 프레임으로 만든 옛 사이트면 링크가 가장 많은 프레임을 홈으로 본다.
   * HTML 에 내용이 없고 JS 로 그리는 사이트(SPA)면 크롬으로 그려서 읽고, 이후 페이지도 모두 그렇게 읽는다.
   */
  private async openHome(sourceUrl: string, openRenderer: () => Promise<RenderSession | null>): Promise<Opened> {
    const fetch: Loader = url => this.fetcher.fetchPage(url);
    const fetched = await fetch(sourceUrl);
    let page = fetched ? this.toPage(fetched.url, fetched.html) : null;
    if (fetched && page && page.links.length < 5) {
      for (const frameUrl of extractFrames(fetched.html, fetched.url).slice(0, 4)) {
        const frame = await fetch(frameUrl);
        if (!frame) continue;
        const framePage = this.toPage(frame.url, frame.html);
        if (framePage.links.length > page.links.length) page = framePage;
      }
    }
    if (page && !looksScriptRendered(page.html, page.links.length)) return { home: page, load: fetch, rendered: false };

    // 바로 받은 HTML 로는 못 읽는다(내용 없음·차단). 크롬으로 그려 본다.
    const session = await openRenderer();
    const rendered = session ? await session.render(sourceUrl) : null;
    const renderedPage = rendered ? this.toPage(rendered.url, rendered.html) : null;
    if (renderedPage && renderedPage.links.length > (page?.links.length ?? 0)) {
      return { home: renderedPage, load: url => session!.render(url), rendered: true };
    }
    if (page && page.links.length > 0) return { home: page, load: fetch, rendered: false };
    if (!page && !renderedPage) throw new SiteExtractError('홈페이지를 열 수 없어요. 주소가 맞는지, 지금 열리는지 확인해 주세요.');
    throw new SiteExtractError('홈페이지 메뉴를 찾지 못했어요. 메뉴가 링크가 아닌 방식으로 만들어진 사이트일 수 있어요.');
  }

  private toPage(url: string, html: string): Page {
    return { url, html, text: pageText(html), links: extractLinks(html, url) };
  }

  private async readInfo(home: Page, links: PageLink[], load: Loader): Promise<ExtractedInfo | null> {
    // 전화·이메일·주소는 보통 맨 아래 꼬리말에 있어, 홈 글은 앞부분과 끝부분을 함께 준다.
    const homeText = home.text.length > 4500 ? `${home.text.slice(0, 3000)}\n…\n${home.text.slice(-1500)}` : home.text;
    const parts = [`[홈 화면]\n${homeText}`];
    for (const link of links) {
      if (link.url === home.url) continue;
      const fetched = await load(link.url);
      if (fetched) parts.push(`[${link.text || link.url}]\n${pageText(fetched.html).slice(0, 5000)}`);
    }
    const r = await this.gpt.json(INFO_PROMPT, parts.join('\n\n').slice(0, 40000));
    if (!r) return null;
    const list = (key: string) => (Array.isArray(r[key]) ? (r[key] as unknown[]) : []).map(v => (v ?? {}) as Record<string, unknown>);
    const worships: ExtractedWorship[] = [];
    for (const o of list('worships')) {
      const name = str(o['name'], 120);
      const time = str(o['time'], 80);
      if (name && time) worships.push({ name, time, place: str(o['place'], 200), daily: o['daily'] === true });
    }
    const visions: ExtractedVision[] = [];
    for (const o of list('visions')) {
      const title = str(o['title'], 80);
      if (title) visions.push({ title, description: str(o['description'], 2000) });
    }
    const histories: ExtractedHistory[] = [];
    for (const o of list('histories')) {
      const year = str(typeof o['year'] === 'number' ? String(o['year']) : o['year'], 16);
      const title = str(o['title'], 200);
      if (year && title) histories.push({ year, title, description: str(o['description'], 1000) });
    }
    const transportations: ExtractedTransportation[] = [];
    for (const o of list('transportations')) {
      const title = str(o['title'], 200);
      if (title) transportations.push({ tag: str(o['tag'], 60) ?? '기타', title, description: str(o['description'], 1000) });
    }
    const staffs: ExtractedStaff[] = [];
    for (const o of list('staffs')) {
      const name = str(o['name'], 80);
      if (name) staffs.push({ name, role: str(o['role'], 80) });
    }
    return {
      name: str(r['name'], 120),
      address: str(r['address'], 200),
      phone: str(r['phone'], 40),
      email: str(r['email'], 200),
      pastorName: str(r['pastorName'], 80),
      pastorGreeting: str(r['pastorGreeting'], 3000),
      worships: worships.slice(0, 15),
      tagline: str(r['tagline'], 200),
      visions: visions.slice(0, 8),
      histories: histories.slice(0, 80),
      transportations: transportations.slice(0, 10),
      staffs: staffs.slice(0, 40),
      banners: [],
    };
  }

  /**
   * 게시판 목록을 다음 쪽으로 넘기며 끝까지 읽어 글 링크(제목·날짜)를 모은다. 최대 limit 개.
   * AI 는 첫 쪽(그리고 규칙으로 글을 못 찾은 쪽)에만 쓴다. 첫 쪽에서 AI 가 고른 글 주소의 모양과
   * 다음 쪽 주소 규칙을 배워, 나머지 쪽은 같은 모양의 링크만 모은다 — 글이 많아도 AI 비용이 늘지 않는다.
   */
  private async listBoard(
    url: string,
    name: string,
    type: SiteBoardType,
    notPosts: Set<string>,
    load: Loader,
    limit: number,
    onPage: (page: number, count: number) => Promise<void>,
  ): Promise<BoardEntry[]> {
    const out: BoardEntry[] = [];
    const visited = new Set<string>();
    const shapes = new Set<string>();
    let template: ((n: number) => string) | null = null;
    let next: string | null = url;
    const fresh = (e: BoardEntry) => !notPosts.has(e.url) && !visited.has(e.url) && !out.some(x => x.url === e.url);

    for (let page = 1; page <= MAX_LIST_PAGES && next && out.length < limit && !visited.has(next); page++) {
      visited.add(next);
      await onPage(page, out.length);
      const fetched = await load(next);
      if (!fetched) break;

      // 1) 배운 규칙으로 읽기(AI 없음)
      const entries = template && shapes.size > 0 ? entriesByShape(fetched.html, fetched.url, shapes).filter(fresh) : [];
      let aiNext: string | null = null;
      // 2) 첫 쪽이거나 규칙으로 못 찾았으면 AI 에 묻고 규칙을 (다시) 배운다
      if (entries.length === 0) {
        const links = extractLinks(fetched.html, fetched.url).slice(0, 300);
        const r = await this.gpt.json(
          LIST_PROMPT,
          `게시판: ${name} (${TYPE_LABEL[type]})\n\n화면 글:\n${pageText(fetched.html).slice(0, 4000)}\n\n링크 목록:\n${numbered(links)}`,
        );
        if (!r) break;
        for (const p of Array.isArray(r['posts']) ? r['posts'] : []) {
          const o = (p ?? {}) as Record<string, unknown>;
          const link = pick(links, o['link']);
          if (!link) continue;
          const entry = { url: link.url, title: str(o['title'], 200) ?? link.text, date: normalizeDate(o['date']) };
          if (!fresh(entry) || entries.some(x => x.url === entry.url)) continue;
          entries.push(entry);
          const shape = linkShape(link.url);
          if (shape) shapes.add(shape);
        }
        aiNext = pick(links, r['nextPageLink'])?.url ?? null;
        if (!template && aiNext) template = pageUrlTemplate(aiNext, page + 1);
      }
      if (entries.length === 0) break;
      for (const e of entries) {
        out.push(e);
        if (out.length >= limit) break;
      }
      next = template ? template(page + 1) : aiNext;
    }
    return out;
  }

  private async mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
    const results: R[] = new Array<R>(items.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await fn(items[index], index);
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return results;
  }
}
