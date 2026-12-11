import type PptxGenJSType from 'pptxgenjs';

// pptxgenjs 는 module.exports 로 내보내므로 require 로 읽는다.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PptxGenJS: typeof PptxGenJSType = require('pptxgenjs');

/**
 * 웹 편집기와 서버가 함께 쓰는 슬라이드 데이터. 위치·크기는 인치(16:9, 13.33×7.5), 글자 크기·줄 간격은 pt, 색은 # 없는 6자리.
 * 이 데이터를 그대로 .pptx 로 옮기므로 웹에서 보이는 모습과 PowerPoint 에서 열린 모습이 같다.
 */
export const SLIDE_W = 13.33;
export const SLIDE_H = 7.5;

export type DeckPara = { text: string; bold?: boolean; after?: number };
export type DeckBox = { x: number; y: number; w: number; h: number };
export type DeckText = DeckBox & {
  type: 'text';
  paras: DeckPara[];
  size: number;
  color: string;
  font: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align: 'left' | 'center' | 'right';
  valign: 'top' | 'middle' | 'bottom';
  line?: number;
};
/** src 는 저장소 키. 웹에는 잠깐 쓰는 주소로 바꿔 보낸다. */
export type DeckImage = DeckBox & { type: 'image'; src: string };
export type DeckShape = DeckBox & { type: 'rect' | 'roundRect'; fill?: string; line?: string; lineWidth?: number; radius?: number };
export type DeckElement = DeckText | DeckImage | DeckShape;
export type DeckSlide = { bg: string; elements: DeckElement[] };
export type Deck = { version: 1; title: string; slides: DeckSlide[] };

const MAX_SLIDES = 300;
const IMAGE_CONCURRENCY = 8;
const MAX_ELEMENTS = 60;
const MAX_TEXT = 5000;
const COLOR = /^[0-9a-fA-F]{6}$/;
const FONTS = ['맑은 고딕', '바탕', '나눔고딕', '나눔명조', '굴림', '돋움', '궁서'];

/** 웹에서 보낸 슬라이드 데이터를 검사해 깨끗한 값만 남긴다. 이미지는 allowImage 가 허락한 키만 쓴다. */
export function sanitizeDeck(input: unknown, allowImage: (key: string) => boolean): Deck {
  const fail = (why: string): never => {
    throw new Error(why);
  };
  const obj = (v: unknown): Record<string, unknown> =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : fail('형식이 잘못됐어요.');
  const num = (v: unknown, min: number, max: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fail('숫자가 잘못됐어요.');
  const color = (v: unknown): string => (typeof v === 'string' && COLOR.test(v) ? v.toUpperCase() : fail('색이 잘못됐어요.'));
  const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : fail('글이 잘못됐어요.'));
  const box = (e: Record<string, unknown>): DeckBox => ({
    x: num(e.x, -SLIDE_W, SLIDE_W * 2),
    y: num(e.y, -SLIDE_H, SLIDE_H * 2),
    w: num(e.w, 0.05, SLIDE_W * 2),
    h: num(e.h, 0.05, SLIDE_H * 2),
  });

  const deck = obj(input);
  const slides = Array.isArray(deck.slides) ? deck.slides : fail('슬라이드가 없어요.');
  if (slides.length === 0 || slides.length > MAX_SLIDES) fail(`슬라이드는 1~${MAX_SLIDES}장까지 만들 수 있어요.`);
  return {
    version: 1,
    title: typeof deck.title === 'string' ? deck.title.slice(0, 200) : '',
    slides: slides.map(raw => {
      const slide = obj(raw);
      const elements = Array.isArray(slide.elements) ? slide.elements : fail('슬라이드가 잘못됐어요.');
      if (elements.length > MAX_ELEMENTS) fail(`한 슬라이드에는 ${MAX_ELEMENTS}개까지 넣을 수 있어요.`);
      return {
        bg: color(slide.bg),
        elements: elements.map((rawEl): DeckElement => {
          const e = obj(rawEl);
          if (e.type === 'text') {
            const paras = Array.isArray(e.paras) ? e.paras : fail('글이 잘못됐어요.');
            if (paras.length > 200) fail('글 상자의 줄이 너무 많아요.');
            let total = 0;
            return {
              type: 'text',
              ...box(e),
              paras: paras.map(rp => {
                const p = obj(rp);
                const text = str(p.text, MAX_TEXT);
                total += text.length;
                if (total > MAX_TEXT) fail('글 상자의 글이 너무 길어요.');
                return {
                  text,
                  ...(p.bold === true ? { bold: true } : p.bold === false ? { bold: false } : {}),
                  ...(p.after ? { after: num(p.after, 0, 200) } : {}),
                };
              }),
              size: num(e.size, 6, 200),
              color: color(e.color),
              font: typeof e.font === 'string' && FONTS.includes(e.font) ? e.font : FONTS[0],
              ...(e.bold ? { bold: true } : {}),
              ...(e.italic ? { italic: true } : {}),
              ...(e.underline ? { underline: true } : {}),
              align: e.align === 'center' || e.align === 'right' ? e.align : 'left',
              valign: e.valign === 'middle' || e.valign === 'bottom' ? e.valign : 'top',
              ...(e.line ? { line: num(e.line, 6, 300) } : {}),
            };
          }
          if (e.type === 'image') {
            const src = str(e.src, 500);
            if (!allowImage(src)) fail('쓸 수 없는 그림이에요.');
            return { type: 'image', ...box(e), src };
          }
          if (e.type === 'rect' || e.type === 'roundRect') {
            return {
              type: e.type,
              ...box(e),
              ...(e.fill ? { fill: color(e.fill) } : {}),
              ...(e.line ? { line: color(e.line), lineWidth: num(e.lineWidth ?? 1, 0.25, 20) } : {}),
              ...(e.type === 'roundRect' ? { radius: num(e.radius ?? 0.12, 0, 2) } : {}),
            };
          }
          return fail('알 수 없는 요소예요.');
        }),
      };
    }),
  };
}

/** 슬라이드에 쓰인 그림 키 */
export function deckImageKeys(deck: Deck): string[] {
  return [...new Set(deck.slides.flatMap(s => s.elements.flatMap(e => (e.type === 'image' ? [e.src] : []))))];
}

/** 슬라이드 데이터를 .pptx 로 만든다. loadImage 는 저장소 키를 data URL 로 바꾼다. */
export async function renderDeckPptx(deck: Deck, loadImage: (key: string) => Promise<string>): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = deck.title;
  // 찬송가 악보가 수십 장이라 하나씩 받으면 오래 걸린다. 여러 장을 함께 받는다.
  const images = new Map<string, string>();
  const keys = deckImageKeys(deck);
  let next = 0;
  const worker = async () => {
    while (next < keys.length) {
      const key = keys[next++];
      images.set(key, await loadImage(key));
    }
  };
  await Promise.all(Array.from({ length: Math.min(IMAGE_CONCURRENCY, keys.length) }, worker));

  for (const s of deck.slides) {
    const slide = pptx.addSlide();
    slide.background = { color: s.bg };
    for (const e of s.elements) {
      const box = { x: e.x, y: e.y, w: e.w, h: e.h };
      if (e.type === 'image') {
        slide.addImage({ data: images.get(e.src)!, ...box });
      } else if (e.type === 'rect' || e.type === 'roundRect') {
        slide.addShape(e.type, {
          ...box,
          fill: e.fill ? { color: e.fill } : { type: 'none' },
          line: e.line ? { color: e.line, width: e.lineWidth ?? 1 } : { type: 'none' },
          ...(e.type === 'roundRect' ? { rectRadius: e.radius ?? 0.12 } : {}),
        });
      } else if (e.type === 'text') {
        const paras = e.paras.length > 0 ? e.paras : [{ text: '' }];
        // 줄마다 문단을 나눈다. pptxgenjs 의 softBreakBefore 는 잘못된 XML 을 만들어 PowerPoint 가 파일을 복구하려 하므로 쓰지 않는다.
        slide.addText(
          paras.map((p, i) => ({
            text: p.text || ' ',
            options: { breakLine: i < paras.length - 1, bold: p.bold ?? e.bold, paraSpaceAfter: p.after || undefined },
          })),
          {
            ...box,
            margin: 0,
            align: e.align,
            valign: e.valign,
            fontFace: e.font,
            fontSize: e.size,
            color: e.color,
            bold: e.bold,
            italic: e.italic,
            underline: e.underline ? { style: 'sng' } : undefined,
            lineSpacing: e.line,
          },
        );
      }
    }
  }
  return (await pptx.write({ outputType: 'nodebuffer' })) as Buffer;
}
