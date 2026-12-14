import { isIP } from 'net';
import { decodeEntities } from '@/onchurch/importer/wordpress-content';

/** 기존 교회 홈페이지 HTML 에서 링크·사진·글을 뽑는 도구(네트워크 없이 문자열만 다룬다). */

export type PageLink = { text: string; url: string };

const SKIP_EXT = /\.(jpe?g|png|gif|webp|bmp|svg|ico|pdf|hwpx?|docx?|pptx?|xlsx?|zip|mp3|mp4|avi|wmv|exe|css|js)(\?|$)/i;
const SKIP_PATH = /(login|logout|join|register|password|member_|signup|admin|bbs\/write|mode=write|write\.php)/i;
const IMAGE_EXT = /\.(jpe?g|png|webp)(\?|$)/i;

/** 상대 주소를 절대 주소로. http(s) 가 아니면(javascript:, mailto:, tel:, #) null. 주소의 #뒷부분은 뗀다. */
export function resolveUrl(href: string, base: string): string | null {
  const raw = decodeEntities(href).trim();
  if (!raw || raw.startsWith('#') || /^(javascript|mailto|tel|sms|data):/i.test(raw)) return null;
  try {
    const url = new URL(raw, base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

const bareHost = (u: string) => new URL(u).hostname.toLowerCase().replace(/^www\./, '');

/** 같은 사이트(www 유무 무시)인지 */
export function sameSite(a: string, b: string): boolean {
  try {
    return bareHost(a) === bareHost(b);
  } catch {
    return false;
  }
}

function innerText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** 같은 사이트로 가는 링크(글자, 주소). 파일·로그인·글쓰기 링크는 뺀다. 주소가 같으면 처음 것(글자가 있는 것)만. */
export function extractLinks(html: string, baseUrl: string): PageLink[] {
  const out: PageLink[] = [];
  const seen = new Map<string, number>();
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1] ?? m[1].match(/\bhref\s*=\s*([^\s>]+)/i)?.[1];
    if (!href) continue;
    const url = resolveUrl(href, baseUrl);
    if (!url || !sameSite(url, baseUrl) || SKIP_EXT.test(url) || SKIP_PATH.test(url)) continue;
    const alt = m[2].match(/\balt\s*=\s*["']([^"']*)["']/i)?.[1] ?? '';
    const text = (innerText(m[2]) || decodeEntities(alt).trim()).slice(0, 80);
    const at = seen.get(url);
    if (at !== undefined) {
      if (!out[at].text && text) out[at].text = text;
      continue;
    }
    seen.set(url, out.length);
    out.push({ text, url });
  }
  return out;
}

/** 프레임으로 만든 옛 사이트: 같은 사이트의 frame/iframe 주소 */
export function extractFrames(html: string, baseUrl: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<i?frame\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    const url = resolveUrl(m[1], baseUrl);
    if (url && sameSite(url, baseUrl) && !out.includes(url)) out.push(url);
  }
  return out;
}

/** 본문 사진 후보(jpg·png·webp). 아이콘·버튼으로 보이는 이름은 뺀다. */
export function extractImages(html: string, baseUrl: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<img\b([^>]*)>/gi)) {
    const src = m[1].match(/\b(?:data-original|data-src|src)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!src) continue;
    const url = resolveUrl(src, baseUrl);
    if (!url || !IMAGE_EXT.test(url) || /(icon|btn|button|bullet|blank|spacer|logo|banner|bg_|_bg)/i.test(url)) continue;
    if (!out.includes(url)) out.push(url);
  }
  return out;
}

/**
 * 홈 화면 사진 후보(배너 고르기용): <img> 와 style 의 background-image. 배너라는 이름도 넣고, 아이콘·로고만 뺀다.
 */
export function extractHomeImages(html: string, baseUrl: string): PageLink[] {
  const out: PageLink[] = [];
  const add = (src: string, text: string) => {
    const url = resolveUrl(src, baseUrl);
    if (!url || !/\.(jpe?g|png|webp|gif)(\?|$)/i.test(url) || /(icon|btn|button|bullet|blank|spacer|logo|favicon)/i.test(url)) return;
    if (!out.some(x => x.url === url)) out.push({ text: text.slice(0, 60), url });
  };
  for (const m of html.matchAll(/<img\b([^>]*)>/gi)) {
    const src = m[1].match(/\b(?:data-original|data-src|src)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (src) add(src, decodeEntities(m[1].match(/\balt\s*=\s*["']([^"']*)["']/i)?.[1] ?? '').trim());
  }
  for (const m of html.matchAll(/background(?:-image)?\s*:[^;"']*url\(\s*(?:&quot;|["'])?([^"')&]+)/gi)) add(m[1], '(배경)');
  return out.slice(0, 40);
}

/** 유튜브 영상 주소(embed·watch·shorts·youtu.be) 하나 */
export function extractYoutube(html: string): string | null {
  const m = html.match(/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=|shorts\/|v\/)|youtu\.be\/)([\w-]{11})/);
  return m ? `https://www.youtube.com/watch?v=${m[1]}` : null;
}

/** 화면에 보이는 글. 링크는 글자만 남기고, 줄 구조는 살린다. */
export function pageText(html: string): string {
  const body = html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
  const s = body
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|iframe|svg|select|form|head)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    // 블록 태그 앞뒤와 링크 끝에서 줄을 나눈다(붙어 있는 메뉴 링크가 한 줄로 뭉치지 않게).
    .replace(/<\/?(p|div|h[1-6]|li|blockquote|section|article|header|footer|nav|tr|dt|dd|table|ul|ol)\b[^>]*>/gi, '\n')
    .replace(/<\/a>/gi, '\n')
    .replace(/<(td|th)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(s)
    .replace(/ /g, ' ')
    .split('\n')
    .map(line => line.replace(/[ \t\r\f\v]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/** <title> 글자 */
export function pageTitle(html: string): string {
  return innerText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '');
}

/**
 * 게시판 글들에서 사이트 공통 부분(메뉴·꼬리말·로고)을 걷어 낸다.
 * 홈 화면에도 있는 줄·사진, 그리고 글 절반 이상(3개 이상일 때)에 똑같이 나오는 줄·사진을 공통으로 본다.
 */
export function stripChrome(pages: { text: string; images: string[] }[], home: { text: string; images: string[] }): { text: string; images: string[] }[] {
  const homeLines = new Set(home.text.split('\n'));
  const homeImages = new Set(home.images);
  const lineCount = new Map<string, number>();
  const imageCount = new Map<string, number>();
  for (const p of pages) {
    for (const line of new Set(p.text.split('\n'))) lineCount.set(line, (lineCount.get(line) ?? 0) + 1);
    for (const img of new Set(p.images)) imageCount.set(img, (imageCount.get(img) ?? 0) + 1);
  }
  const limit = pages.length >= 3 ? Math.ceil(pages.length / 2) : Infinity;
  return pages.map(p => ({
    text: p.text
      .split('\n')
      .filter(line => !homeLines.has(line) && (lineCount.get(line) ?? 0) < limit)
      .join('\n')
      .trim(),
    images: p.images.filter(img => !homeImages.has(img) && (imageCount.get(img) ?? 0) < limit),
  }));
}

/** 'YYYY-MM-DD' 로 맞춘다. 못 읽으면 null. */
export function normalizeDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = value.match(/(\d{4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 내부망·자기 자신 주소인지(이런 곳으로는 요청하지 않는다) */
export function isPrivateAddress(address: string): boolean {
  let ip = address.toLowerCase();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (isIP(ip) === 6) {
    return ip === '::' || ip === '::1' || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip);
  }
  return true;
}
