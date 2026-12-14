import { extractLinks, normalizeDate, resolveUrl } from '@/onchurch/site-import/site-page';

/**
 * 게시판 목록을 AI 없이 넘겨 읽는 도구.
 * 첫 쪽에서 AI 가 고른 글 주소의 '모양'(숫자만 다른 주소)과 다음 쪽 주소 규칙을 배워, 나머지 쪽은 규칙으로 읽는다.
 */

export type BoardEntry = { url: string; title: string; date: string | null };

// 쪽·검색·정렬 값은 같은 글이어도 쪽마다 달라지므로 모양에서 뺀다.
const PAGING_KEYS = new Set([
  'page',
  'p',
  'pg',
  'pageno',
  'page_no',
  'pageindex',
  'cpage',
  'curpage',
  'currentpage',
  'npage',
  'sst',
  'sod',
  'sfl',
  'stx',
  'sca',
  'spt',
  'sop',
  'search',
  'keyword',
  'searchword',
  'searchtype',
  'category',
]);
const NUMERIC = /^\d+$/;
const NUMERIC_FILE = /^\d+\.[a-z]{2,5}$/i;

/** 숫자만 다른 주소를 같게 보는 '모양'. 예: /sermon/view.php?id=12&page=3 → sermon/view.php?id={n} */
export function linkShape(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const path = u.pathname
    .split('/')
    .map(seg => (NUMERIC.test(seg) ? '{n}' : NUMERIC_FILE.test(seg) ? '{n}.' + seg.split('.').pop() : seg))
    .join('/');
  const query = [...u.searchParams.entries()]
    .filter(([k]) => !PAGING_KEYS.has(k.toLowerCase()))
    .map(([k, v]) => `${k}=${NUMERIC.test(v) ? '{n}' : v}`)
    .sort()
    .join('&');
  return `${u.hostname.replace(/^www\./, '')}${path}?${query}`;
}

/**
 * 첫 쪽 → 다음 쪽 주소에서 쪽 번호 자리를 찾아 n 쪽 주소를 만드는 함수. 못 찾으면 null.
 * 예: list.php?page=2 → n => list.php?page=n,  /board/list/2 → n => /board/list/n
 */
export function pageUrlTemplate(nextUrl: string, nextPage: number): ((n: number) => string) | null {
  let u: URL;
  try {
    u = new URL(nextUrl);
  } catch {
    return null;
  }
  const want = String(nextPage);
  for (const [k, v] of u.searchParams.entries()) {
    if (v !== want) continue;
    return n => {
      const x = new URL(nextUrl);
      x.searchParams.set(k, String(n));
      return x.toString();
    };
  }
  const segs = u.pathname.split('/');
  const at = segs.lastIndexOf(want);
  if (at > 0) {
    return n => {
      const x = new URL(nextUrl);
      const s = [...segs];
      s[at] = String(n);
      x.pathname = s.join('/');
      return x.toString();
    };
  }
  return null;
}

const DATE_4 = /(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/;
const DATE_2 = /(?<![\d-])(\d{2})[-.](\d{2})[-.](\d{2})(?![\d-])/;

/** 글자에서 날짜 하나(YYYY-MM-DD). 'YY.MM.DD' 도 20YY 로 읽는다. */
export function findDate(text: string): string | null {
  const four = text.match(DATE_4);
  if (four) return normalizeDate(four[0]);
  const two = text.match(DATE_2);
  return two ? normalizeDate(`20${two[1]}-${two[2]}-${two[3]}`) : null;
}

const strip = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');

/** 링크 글자에서 제목만: 앞의 ▶·• 같은 표시와 날짜를 뗀다. */
export function cleanTitle(text: string): string {
  return text
    .replace(DATE_4, ' ')
    .replace(DATE_2, ' ')
    .replace(/^[\s▶►▷•·\-–—*]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 목록 쪽에서 배운 모양과 같은 글 링크를 화면 순서대로 뽑는다. 날짜는 그 링크부터 다음 글 링크 앞까지의 글자에서 찾는다.
 */
export function entriesByShape(html: string, baseUrl: string, shapes: Set<string>): BoardEntry[] {
  const wanted = new Set(
    extractLinks(html, baseUrl)
      .filter(l => shapes.has(linkShape(l.url) ?? ''))
      .map(l => l.url),
  );
  if (wanted.size === 0) return [];
  // 링크 글자와 위치를 다시 훑는다(extractLinks 는 위치를 주지 않는다).
  const hits: { url: string; text: string; start: number; end: number }[] = [];
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1] ?? m[1].match(/\bhref\s*=\s*([^\s>]+)/i)?.[1];
    if (!href) continue;
    const url = resolveUrl(href, baseUrl);
    if (!url || !wanted.has(url)) continue;
    hits.push({ url, text: strip(m[2]).trim(), start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  const out: BoardEntry[] = [];
  hits.forEach((h, i) => {
    const following = hits.slice(i + 1).find(x => x.url !== h.url);
    const around = strip(html.slice(h.start, following ? following.start : Math.min(html.length, h.end + 1500)));
    const existing = out.find(e => e.url === h.url);
    if (existing) {
      if (!existing.title) existing.title = cleanTitle(h.text);
      if (!existing.date) existing.date = findDate(around);
      return;
    }
    out.push({ url: h.url, title: cleanTitle(h.text).slice(0, 200), date: findDate(around) });
  });
  return out;
}
