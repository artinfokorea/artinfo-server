// 예배 순서 → PPT(.pptx). 웹(onchurch-client)에서 만들던 것을 서버로 옮겼다. 화면을 닫아도 서버 작업으로 끝까지 만든다.
// 좌표는 인치, 글자 크기·간격은 pt.
import type PptxGenJSType from 'pptxgenjs';
import { BibleRange, BibleRangeResult } from '@/onchurch/worship-ppt/bible-text';
import { WorshipOrderItem } from '@/onchurch/worship-ppt/worship-order';

// pptxgenjs 는 module.exports 로 내보내 default import 로는 읽히지 않는다.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PptxGenJS: typeof PptxGenJSType = require('pptxgenjs');

/* ───────────── 템플릿 ───────────── */

export const SLIDE_W = 13.33;
export const SLIDE_H = 7.5;
const GOTHIC = '맑은 고딕';
const BATANG = '바탕';
const BODY_FONT = GOTHIC;

/** 배경 도형. fill 은 채운 사각형, line 은 테두리만 있는 사각형(두께는 pt). 색은 # 없는 6자리. */
type Decor = { x: number; y: number; w: number; h: number } & ({ fill: string } | { line: string; width: number });
type Surface = { bg: string; decor: Decor[] };

export type WorshipTemplate = {
  id: string;
  titleFont: string;
  align: 'left' | 'center';
  left: number;
  cover: Surface & { title: string; sub: string };
  page: Surface & { title: string; label: string; text: string; muted: string };
};

export const DEFAULT_TEMPLATE_ID = 'church';
export const TEMPLATE_IDS = [DEFAULT_TEMPLATE_ID, 'night', 'classic', 'dawn'];

/** 웹의 lib/worship-templates.ts 와 같은 색·도형. 교회 색("#rrggbb")을 반영한다. */
export function worshipTemplate(id: string, colors: { main: string; point: string }): WorshipTemplate {
  const main = colors.main.replace('#', '');
  const point = colors.point.replace('#', '');
  const templates: WorshipTemplate[] = [
    {
      id: DEFAULT_TEMPLATE_ID,
      titleFont: GOTHIC,
      align: 'center',
      left: 0.8,
      cover: { bg: main, decor: [], title: 'FFFFFF', sub: 'FFFFFF' },
      page: { bg: 'FFFFFF', decor: [{ x: 0, y: 0, w: SLIDE_W, h: 0.22, fill: main }], title: main, label: point, text: '1A202C', muted: '5A6678' },
    },
    {
      id: 'night',
      titleFont: GOTHIC,
      align: 'center',
      left: 0.8,
      cover: { bg: '14213D', decor: [{ x: SLIDE_W / 2 - 0.6, y: 5.35, w: 1.2, h: 0.05, fill: 'F2C879' }], title: 'FFFFFF', sub: 'D5DDEC' },
      page: { bg: '14213D', decor: [], title: 'FFFFFF', label: 'F2C879', text: 'FFFFFF', muted: 'AEBBD2' },
    },
    {
      id: 'classic',
      titleFont: BATANG,
      align: 'center',
      left: 0.8,
      cover: {
        bg: '23443A',
        decor: [
          { x: 0.35, y: 0.35, w: SLIDE_W - 0.7, h: SLIDE_H - 0.7, line: 'C9D8C5', width: 2.25 },
          { x: 0.48, y: 0.48, w: SLIDE_W - 0.96, h: SLIDE_H - 0.96, line: 'C9D8C5', width: 0.75 },
        ],
        title: 'FFFFFF',
        sub: 'DDE8DA',
      },
      page: {
        bg: 'F3F7F2',
        decor: [{ x: 0.2, y: 0.2, w: SLIDE_W - 0.4, h: SLIDE_H - 0.4, line: '8CA894', width: 1.25 }],
        title: '23443A',
        label: '8A3348',
        text: '1D2B26',
        muted: '53675E',
      },
    },
    {
      id: 'dawn',
      titleFont: GOTHIC,
      align: 'left',
      left: 1.2,
      cover: {
        bg: 'DCEBF5',
        decor: [
          { x: 0, y: 0, w: 0.4, h: 4.6, fill: '2F6690' },
          { x: 0, y: 4.6, w: 0.4, h: SLIDE_H - 4.6, fill: 'F0A58F' },
        ],
        title: '173F5F',
        sub: '35566F',
      },
      page: {
        bg: 'F6FAFD',
        decor: [
          { x: 0, y: 0, w: 0.2, h: 4.6, fill: '2F6690' },
          { x: 0, y: 4.6, w: 0.2, h: SLIDE_H - 4.6, fill: 'F0A58F' },
        ],
        title: '173F5F',
        label: '2F6690',
        text: '1B2A36',
        muted: '566B7B',
      },
    },
  ];
  return templates.find(t => t.id === id) ?? templates[0];
}

/* ───────────── 성경 장절 표기 ───────────── */

// [약칭, 전체 이름, 그 밖의 이름…] — 성경 순서대로. 순번이 bible-text.ts 의 book 번호와 같다.
const BOOKS: string[][] = [
  ['창', '창세기'],
  ['출', '출애굽기'],
  ['레', '레위기'],
  ['민', '민수기'],
  ['신', '신명기'],
  ['수', '여호수아'],
  ['삿', '사사기'],
  ['룻', '룻기'],
  ['삼상', '사무엘상'],
  ['삼하', '사무엘하'],
  ['왕상', '열왕기상'],
  ['왕하', '열왕기하'],
  ['대상', '역대상'],
  ['대하', '역대하'],
  ['스', '에스라'],
  ['느', '느헤미야'],
  ['에', '에스더'],
  ['욥', '욥기'],
  ['시', '시편'],
  ['잠', '잠언'],
  ['전', '전도서'],
  ['아', '아가'],
  ['사', '이사야'],
  ['렘', '예레미야'],
  ['애', '예레미야애가', '예레미야 애가'],
  ['겔', '에스겔'],
  ['단', '다니엘'],
  ['호', '호세아'],
  ['욜', '요엘'],
  ['암', '아모스'],
  ['옵', '오바댜'],
  ['욘', '요나'],
  ['미', '미가'],
  ['나', '나훔'],
  ['합', '하박국'],
  ['습', '스바냐'],
  ['학', '학개'],
  ['슥', '스가랴'],
  ['말', '말라기'],
  ['마', '마태복음', '마태'],
  ['막', '마가복음', '마가'],
  ['눅', '누가복음', '누가'],
  ['요', '요한복음', '요한'],
  ['행', '사도행전'],
  ['롬', '로마서'],
  ['고전', '고린도전서'],
  ['고후', '고린도후서'],
  ['갈', '갈라디아서'],
  ['엡', '에베소서'],
  ['빌', '빌립보서'],
  ['골', '골로새서'],
  ['살전', '데살로니가전서'],
  ['살후', '데살로니가후서'],
  ['딤전', '디모데전서'],
  ['딤후', '디모데후서'],
  ['딛', '디도서'],
  ['몬', '빌레몬서'],
  ['히', '히브리서'],
  ['약', '야고보서'],
  ['벧전', '베드로전서'],
  ['벧후', '베드로후서'],
  ['요일', '요한일서', '요한1서'],
  ['요이', '요한이서', '요한2서'],
  ['요삼', '요한삼서', '요한3서'],
  ['유', '유다서'],
  ['계', '요한계시록', '계시록'],
];
const BOOK_INDEX = new Map(BOOKS.flatMap((names, i) => names.map(n => [n, i] as const)));
const NAMES = [...BOOK_INDEX.keys()].sort((a, b) => b.length - a.length).join('|');
const DASH = '[-~–—∼〜]';
const SEP = '\\s*([:：]|장|편)\\s*';
const NOT_CHAPTER = '(?!\\d|\\s*(?:[:：]|장|편))';
const REFERENCE = new RegExp(
  `(?:^|[^가-힣])(${NAMES})\\s*(\\d{1,3})${SEP}` +
    `(?:(\\d{1,3})\\s*절?(?:\\s*${DASH}\\s*(?:(\\d{1,3})${SEP})?(\\d{1,3})${NOT_CHAPTER}\\s*절?)?` +
    `((?:\\s*,\\s*\\d{1,3}${NOT_CHAPTER}\\s*절?(?:\\s*${DASH}\\s*\\d{1,3}${NOT_CHAPTER}\\s*절?)?)*))?`,
  'g',
);

/** '시편 23:1-6', '요 3장 16절', '마 5:1-3, 7', '창 1:1-2:3', '시편 23편' 같은 표기를 찾는다. */
export function parseReferences(text: string): BibleRange[] {
  const result: BibleRange[] = [];
  for (const m of text.matchAll(REFERENCE)) {
    const book = BOOK_INDEX.get(m[1])!;
    const chapter = Number(m[2]);
    if (!m[4]) {
      // '요 3:' 처럼 절이 빠진 표기는 장 전체로 넘겨짚지 않는다.
      if (m[3] === '장' || m[3] === '편') result.push({ book, fromChapter: chapter, from: 1, toChapter: chapter, to: null });
      continue;
    }
    const from = Number(m[4]);
    const toChapter = m[5] ? Number(m[5]) : chapter;
    result.push({ book, fromChapter: chapter, from, toChapter, to: m[7] ? Number(m[7]) : from });
    for (const extra of (m[8] ?? '').matchAll(new RegExp(`(\\d+)\\s*절?(?:\\s*${DASH}\\s*(\\d+))?`, 'g'))) {
      result.push({ book, fromChapter: toChapter, from: Number(extra[1]), toChapter, to: Number(extra[2] ?? extra[1]) });
    }
  }
  return result;
}

export function rangeLabel(r: BibleRange): string {
  const start = `${BOOKS[r.book][1]} ${r.fromChapter}`;
  if (r.to === null) return `${start}${BOOKS[r.book][0] === '시' ? '편' : '장'}`;
  if (r.toChapter !== r.fromChapter) return `${start}:${r.from}-${r.toChapter}:${r.to}`;
  return `${start}:${r.from}${r.to === r.from ? '' : `-${r.to}`}`;
}

/** 장 150, 절 200까지. 잘못 읽은 숫자를 걸러낸다. */
export function isValidRange(r: BibleRange): boolean {
  const within = (n: number, max: number) => n >= 1 && n <= max;
  return within(r.fromChapter, 150) && within(r.toChapter, 150) && within(r.from, 200) && (r.to === null || within(r.to, 200));
}

/* ───────────── 순서별 내용 찾기 ───────────── */

export type ContentBlock = { title: string } & ({ paragraphs: string[]; verses?: boolean } | { hymn: number; pages: number });

export type WorshipCatalog = {
  readings: Record<number, string[] | undefined>;
  hymnPages: number[];
  creed: string[];
};

const LAST_HYMN = 645;

export function readingNumber(row: { item: string; detail: string }): number {
  const label = `${row.item} ${row.detail}`;
  return Number(row.detail.match(/^\s*(?:교독문?\s*)?(?:제\s*)?(\d{1,3})(?!\d)/)?.[1] ?? label.match(/교독문?\s*[:：]?\s*(?:제\s*)?(\d{1,3})(?!\d)/)?.[1] ?? 0);
}

/** 이 줄에 넣을 성경 장절. 교독문·사도신경·찬송·설교 순서면 넣지 않는다. */
export function bibleRanges(row: { item: string; detail: string }): BibleRange[] {
  const label = `${row.item} ${row.detail}`.trim();
  if (/교독|사도신경|신앙\s*고백|찬송|송영/.test(label)) return [];
  // 설교 제목 옆의 장절은 보통 성경봉독에서 이미 읽은 본문이라 다시 넣지 않는다.
  if (/설교|말씀\s*선포/.test(row.item)) return [];
  return parseReferences(label).filter(isValidRange);
}

/** 순서 한 줄에 넣을 교독문·사도신경·찬송가 악보·성경 본문. 찾지 못하면 순서 제목 슬라이드만 넣는다. */
export function findBlocks(row: { item: string; detail: string }, catalog: WorshipCatalog, verses: Map<string, BibleRangeResult>): ContentBlock[] {
  const label = `${row.item} ${row.detail}`.trim();
  if (/교독/.test(label)) {
    const n = readingNumber(row);
    const paragraphs = n ? catalog.readings[n] : undefined;
    return paragraphs?.length ? [{ title: `교독문 ${n}번`, paragraphs }] : [];
  }
  if (/사도신경|신앙\s*고백/.test(label)) return [{ title: '사도신경', paragraphs: catalog.creed }];
  if (/찬송|송영/.test(label) || (/찬양/.test(row.item) && /^\s*\d+\s*장/.test(row.detail))) {
    const marked = [...label.matchAll(/(?:^|[^\d])(\d{1,3})\s*장/g)].map(m => Number(m[1]));
    const numbers = marked.length > 0 ? marked : [Number(row.detail.match(/^\D{0,6}(\d{1,3})(?!\d)/)?.[1] ?? 0)];
    return [...new Set(numbers)]
      .filter(n => n >= 1 && n <= LAST_HYMN && catalog.hymnPages[n - 1])
      .map(n => ({ title: `새찬송가 ${n}장`, hymn: n, pages: catalog.hymnPages[n - 1] }));
  }
  const blocks: ContentBlock[] = [];
  for (const range of bibleRanges(row)) {
    const found = verses.get(rangeLabel(range));
    if (found?.paragraphs.length) blocks.push({ title: rangeLabel(range), paragraphs: found.paragraphs, verses: true });
  }
  return blocks;
}

/* ───────────── 본문 글자 배치 ───────────── */

// 줄 간격을 고정값으로 넣어 글꼴이 바뀌어도 한 장에 들어가는 분량이 같다.
const BODY_TEXT = { size: 34, height: 396 };
type Spacing = { line: number; gap: number };
const LEFT_SPACING: Spacing = { line: 48, gap: 26 };
// 사도신경처럼 짧은 줄을 가운데에 놓을 때는 줄 사이를 더 벌린다.
const CENTER_SPACING: Spacing = { line: 58, gap: 24 };
// 한 줄 너비. 한글 1칸, 공백·숫자·기호는 약 반 칸으로 센다.
const LINE_WIDTH = 22;

export type TextRow = { label: string; lines: string[] };
export type TextLayout = { labeled: boolean; centered: boolean; spacing: Spacing; pages: TextRow[][] };

const VERSE_LABEL = /^((?:\d+:)?\d+(?:-\d+)?)\s+(?=\S)/;
const SPEAKER_LABEL = /^(인도자|사회자|회중|성도|다\s?같이|다\s?함께)\s*[·:：]\s*(?=\S)/;

/** 함께 읽는 줄(굵게 표시) */
function isCongregation(label: string): boolean {
  return /^(회중|성도|다)/.test(label);
}

function textWidth(text: string): number {
  let width = 0;
  for (const ch of text) width += /[ᄀ-￿]/.test(ch) ? 1 : 0.55;
  return width;
}

// 낱말 중간에서 끊기지 않게 띄어쓰기에서 줄을 바꾼다. 한 줄보다 긴 낱말만 글자 수로 자른다.
function wrap(text: string): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(/\s+/).flatMap(w => (textWidth(w) > LINE_WIDTH ? (w.match(new RegExp(`.{1,${LINE_WIDTH}}`, 'gu')) ?? []) : [w]))) {
    const joined = current ? `${current} ${word}` : word;
    if (current && textWidth(joined) > LINE_WIDTH) {
      lines.push(current);
      current = word;
    } else current = joined;
  }
  return current ? [...lines, current] : lines;
}

function rowsHeight(rows: TextRow[], { line, gap }: Spacing): number {
  return rows.reduce((sum, r) => sum + r.lines.length * line, 0) + Math.max(0, rows.length - 1) * gap;
}

function fillPages(groups: TextRow[][], height: number, spacing: Spacing): TextRow[][] {
  const pages: TextRow[][] = [];
  for (const group of groups) {
    const last = pages[pages.length - 1];
    if (last && rowsHeight([...last, ...group], spacing) <= height) last.push(...group);
    else pages.push([...group]);
  }
  return pages;
}

/** 본문을 줄과 슬라이드로 나눈다. 교독의 인도자·회중은 되도록 같은 장에 둔다. */
export function layoutText(block: { title: string; paragraphs: string[]; verses?: boolean }): TextLayout {
  const parsed = block.paragraphs.map(paragraph => {
    const match = paragraph.match(block.verses ? VERSE_LABEL : SPEAKER_LABEL);
    const text = match ? paragraph.slice(match[0].length) : paragraph;
    const phrases = text.split('\n');
    return { label: match?.[1] ?? '', lines: phrases.flatMap(wrap), short: phrases.every(p => textWidth(p) <= LINE_WIDTH) };
  });
  const labeled = parsed.some(r => r.label);
  const centered = !labeled && (/사도신경|신앙\s*고백/.test(block.title) || parsed.every(r => r.short));
  const spacing = centered ? CENTER_SPACING : LEFT_SPACING;
  const maxLines = Math.floor(BODY_TEXT.height / spacing.line);

  const groups: TextRow[][] = [];
  for (const { label, lines } of parsed) {
    // 한 장보다 긴 문단은 나눠 담고, 이어지는 장에는 번호를 다시 쓰지 않는다.
    for (let i = 0; i < lines.length; i += maxLines) {
      const row = { label: i === 0 ? label : '', lines: lines.slice(i, i + maxLines) };
      const last = groups[groups.length - 1];
      const answers = i === 0 && isCongregation(label) && last?.length === 1 && /^(인도자|사회자)$/.test(last[0].label);
      if (answers && rowsHeight([...last, row], spacing) <= BODY_TEXT.height) last.push(row);
      else groups.push([row]);
    }
  }
  // 장수를 늘리지 않으면서 분량을 고르게 나눠, 마지막 장에 한 줄만 남는 일을 줄인다.
  let pages = fillPages(groups, BODY_TEXT.height, spacing);
  const count = pages.length;
  for (let height = BODY_TEXT.height - 6; height > 0; height -= 6) {
    const next = fillPages(groups, height, spacing);
    if (next.length > count) break;
    pages = next;
  }
  return { labeled, centered, spacing, pages };
}

/* ───────────── PPT 만들기 ───────────── */

export type WorshipDeckInput = {
  churchName: string;
  serviceName: string;
  /** YYYY-MM-DD. 비어 있으면 표지에 날짜를 넣지 않는다. */
  serviceDate: string;
  items: (WorshipOrderItem & { blocks: ContentBlock[] })[];
  template: WorshipTemplate;
  /** PNG data URL 과 가로/세로 비율 */
  logo: { data: string; ratio: number } | null;
  /** 새찬송가 악보 한 장(PNG data URL) */
  hymnSlide: (hymn: number, page: number) => Promise<string>;
};

const PT = 72;
const BODY_Y = 1.4;
const BODY_H = BODY_TEXT.height / PT;

// 긴 글이 슬라이드 밖으로 나가지 않도록 글자 수에 맞춰 크기를 줄인다.
function fitSize(text: string, steps: [number, number][], min: number): number {
  return steps.find(([max]) => text.length <= max)?.[1] ?? min;
}

function dateLabel(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : '';
}

export function deckFileName(serviceDate: string, serviceName: string): string {
  const safeName = [serviceDate, serviceName]
    .filter(Boolean)
    .join(' ')
    .replace(/[\\/:*?"<>|]/g, '')
    .trim();
  return `${safeName || '예배'}.pptx`;
}

type Para = { text: string; bold?: boolean; after?: number };
type Box = { x: number; y: number; w: number; h: number };
type TextStyle = { size: number; color: string; font: string; bold?: boolean; align: 'left' | 'center'; valign: 'top' | 'middle'; line?: number };
type Slide = ReturnType<InstanceType<typeof PptxGenJS>['addSlide']>;

function addText(slide: Slide, content: string | Para[], box: Box, style: TextStyle): void {
  const paras = typeof content === 'string' ? content.split('\n').map(text => ({ text }) as Para) : content;
  // 줄마다 문단을 나눈다. pptxgenjs 의 softBreakBefore 는 잘못된 XML 을 만들어 PowerPoint 가 파일을 복구하려 하므로 쓰지 않는다.
  slide.addText(
    paras.map((p, i) => ({
      text: p.text || ' ',
      options: { breakLine: i < paras.length - 1, bold: p.bold ?? style.bold, paraSpaceAfter: p.after || undefined },
    })),
    {
      ...box,
      margin: 0,
      align: style.align,
      valign: style.valign,
      fontFace: style.font,
      fontSize: style.size,
      color: style.color,
      bold: style.bold,
      lineSpacing: style.line,
    },
  );
}

function addSurface(pptx: InstanceType<typeof PptxGenJS>, style: Surface): Slide {
  const slide = pptx.addSlide();
  slide.background = { color: style.bg };
  for (const d of style.decor) {
    const box = { x: d.x, y: d.y, w: d.w, h: d.h };
    if ('fill' in d) slide.addShape('rect', { ...box, fill: { color: d.fill } });
    else slide.addShape('rect', { ...box, line: { color: d.line, width: d.width } });
  }
  return slide;
}

/** 슬라이드 수와 .pptx 파일 */
export async function buildWorshipPptx(input: WorshipDeckInput): Promise<{ buffer: Buffer; slides: number }> {
  const { cover: coverStyle, page: pageStyle, titleFont, align, left } = input.template;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = `${input.churchName} ${input.serviceName}`.trim();
  let slides = 0;
  const surface = (style: Surface) => {
    slides++;
    return addSurface(pptx, style);
  };
  // 표지와 순서 제목에 공통으로 쓰는 글 상자
  const heading = (y: number, h: number, size: number, color: string, bold = false): [Box, TextStyle] => [
    { x: left, y, w: SLIDE_W - left - 0.8, h },
    { align, valign: 'middle', font: titleFont, size, color, bold },
  ];

  const cover = surface(coverStyle);
  if (input.logo) {
    // 어두운 배경에서도 로고가 보이도록 흰 판 위에 올린다.
    const h = input.logo.ratio > 3 ? 3 / input.logo.ratio : 1;
    const w = h * input.logo.ratio;
    const x = align === 'left' ? left + 0.2 : (SLIDE_W - w) / 2;
    cover.addShape('roundRect', { x: x - 0.2, y: 0.8, w: w + 0.4, h: h + 0.4, fill: { color: 'FFFFFF' }, rectRadius: 0.12 });
    cover.addImage({ data: input.logo.data, x, y: 1, w, h });
  }
  addText(
    cover,
    input.serviceName,
    ...heading(
      2.7,
      1.5,
      fitSize(
        input.serviceName,
        [
          [14, 60],
          [24, 48],
        ],
        36,
      ),
      coverStyle.title,
      true,
    ),
  );
  const date = dateLabel(input.serviceDate);
  if (date) addText(cover, date, ...heading(4.3, 0.7, 26, coverStyle.sub));
  if (input.churchName) addText(cover, input.churchName, ...heading(6.1, 0.6, 22, coverStyle.sub));

  for (const { item, detail, leader, blocks } of input.items) {
    const slide = surface(pageStyle);
    if (detail) {
      addText(slide, item, ...heading(1.2, 0.9, fitSize(item, [[20, 34]], 26), pageStyle.label, true));
      addText(
        slide,
        detail,
        ...heading(
          2.2,
          3,
          fitSize(
            detail,
            [
              [14, 60],
              [28, 48],
              [60, 36],
            ],
            28,
          ),
          pageStyle.title,
          true,
        ),
      );
    } else {
      addText(
        slide,
        item,
        ...heading(
          2,
          3,
          fitSize(
            item,
            [
              [12, 66],
              [24, 50],
            ],
            36,
          ),
          pageStyle.title,
          true,
        ),
      );
    }
    if (leader) addText(slide, leader, ...heading(5.5, 0.8, 28, pageStyle.muted));

    for (const block of blocks) {
      if ('hymn' in block) {
        for (let page = 1; page <= block.pages; page++) {
          const data = await input.hymnSlide(block.hymn, page);
          const sheet = surface({ bg: 'FFFFFF', decor: [] });
          sheet.addImage({ data, x: 0, y: 0, w: SLIDE_W, h: SLIDE_H });
        }
        continue;
      }
      const { labeled, centered, spacing, pages } = layoutText(block);
      const longestLabel = Math.max(0, ...pages.flat().map(r => r.label.length));
      const labelW = !block.verses || longestLabel > 3 ? 1.4 : 0.9;
      for (const page of pages) {
        const body = surface(pageStyle);
        addText(
          body,
          block.title,
          { x: 0.8, y: 0.5, w: SLIDE_W - 1.6, h: 0.65 },
          {
            align: centered ? 'center' : 'left',
            valign: 'middle',
            font: titleFont,
            size: fitSize(block.title, [[30, 24]], 18),
            bold: true,
            color: pageStyle.label,
          },
        );
        const textX = labeled ? 0.8 + labelW : 0.8;
        // 간격은 문단 간격으로 넣는다. 표의 행 높이로 만들면 이를 무시하는 프로그램에서 절이 붙어 보인다.
        const gapAfter = (i: number) => (i < page.length - 1 ? spacing.gap : 0);
        if (labeled) {
          // 번호·역할은 왼쪽 상자에 따로 넣고, 본문 줄 수만큼 아래를 띄워 다음 절의 첫 줄과 높이를 맞춘다.
          addText(
            body,
            page.map((row, i) => ({ text: row.label || ' ', after: (row.lines.length - 1) * spacing.line + gapAfter(i) })),
            { x: 0.8, y: BODY_Y, w: labelW, h: BODY_H },
            { align: 'left', valign: 'top', font: BODY_FONT, size: 22, line: spacing.line, bold: true, color: pageStyle.label },
          );
        }
        addText(
          body,
          page.flatMap((row, i) =>
            row.lines.map((text, k) => ({ text, bold: isCongregation(row.label), after: k === row.lines.length - 1 ? gapAfter(i) : 0 })),
          ),
          { x: textX, y: BODY_Y, w: SLIDE_W - 0.8 - textX, h: BODY_H },
          {
            align: centered ? 'center' : 'left',
            valign: centered ? 'middle' : 'top',
            font: BODY_FONT,
            size: BODY_TEXT.size,
            line: spacing.line,
            color: pageStyle.text,
          },
        );
      }
    }
  }

  const buffer = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer;
  return { buffer, slides };
}
