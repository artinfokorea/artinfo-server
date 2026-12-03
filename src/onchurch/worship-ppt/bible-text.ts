// 성경 txt('창1:1 본문')를 절 단위로 읽고, 장절 범위의 본문을 찾는다.
// 본문 데이터는 저장소에 두지 않는다(마스터가 등록해 DB 에만 있다).

/** 파일에서 쓰는 책 약칭(성경 순서). 순번이 곧 book 번호이며, 웹의 lib/bible-text.ts 와 순서가 같아야 한다. */
export const BIBLE_BOOKS = (
  '창 출 레 민 신 수 삿 룻 삼상 삼하 왕상 왕하 대상 대하 스 느 에 욥 시 잠 전 아 사 렘 애 겔 단 호 욜 암 옵 욘 미 나 합 습 학 슥 말 ' +
  '마 막 눅 요 행 롬 고전 고후 갈 엡 빌 골 살전 살후 딤전 딤후 딛 몬 히 약 벧전 벧후 요일 요이 요삼 유 계'
).split(' ');
const BOOK_INDEX = new Map(BIBLE_BOOKS.map((name, i) => [name, i]));

/** 한 범위에서 돌려주는 최대 절 수 */
export const MAX_VERSES = 60;

export interface BibleVerse {
  book: number;
  chapter: number;
  from: number;
  /** 합쳐진 절(6:18-19)의 끝. 보통은 from 과 같다. */
  to: number;
  text: string;
}

export interface BibleRange {
  book: number;
  fromChapter: number;
  from: number;
  toChapter: number;
  /** null 이면 장 끝까지 */
  to: number | null;
}

export interface BibleRangeResult {
  paragraphs: string[];
  /** 본문 데이터에 없는 절 */
  missing: string[];
  truncated: boolean;
}

export function decodeText(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('euc-kr').decode(buffer); // CP949 까지 읽는다
  }
}

/**
 * 시중 파일에서 보이는 모양도 처리한다.
 * - '신6:18-19 본문': 합쳐진 절
 * - 새 책의 1:1 이 앞 책 마지막 줄 끝에 붙어 있음
 * - '창35:본문'(절 번호 없음): 같은 장이면 앞 절에 이어 붙이고, 새 장이면 1절(바로 뒤에 1절이 있으면 제목이라 버린다)
 */
export function parseBible(source: string): { version: string | null; verses: BibleVerse[] } {
  const lines: string[] = [];
  for (const raw of source.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    const head = line.match(/^([가-힣]{1,2})\d+:/);
    const book = head ? BOOK_INDEX.get(head[1]) : undefined;
    const next = book === undefined ? undefined : BIBLE_BOOKS[book + 1];
    if (head && next) {
      const at = line.indexOf(`${next}1:`, head[0].length);
      if (at > 0) {
        lines.push(line.slice(0, at));
        line = line.slice(at);
      }
    }
    lines.push(line);
  }

  const verses: BibleVerse[] = [];
  lines.forEach((line, i) => {
    const m = line.match(/^([가-힣]{1,2})(\d+):(?:(\d+)(?:-(\d+))?(?=\s))?/);
    const book = m ? BOOK_INDEX.get(m[1]) : undefined;
    if (!m || book === undefined) return;
    const chapter = Number(m[2]);
    const text = line
      .slice(m[0].length)
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!m[3]) {
      const prev = verses[verses.length - 1];
      if (prev && prev.book === book && prev.chapter === chapter) {
        prev.text = `${prev.text} ${text}`.trim();
        return;
      }
      if (lines[i + 1]?.startsWith(`${m[1]}${m[2]}:1 `)) return;
    }
    const from = m[3] ? Number(m[3]) : 1;
    verses.push({ book, chapter, from, to: m[4] ? Number(m[4]) : from, text });
  });

  // 파일 이름은 틀릴 수 있어 본문의 표현 차이(요 3:16)로 번역본을 가린다.
  const john = BOOK_INDEX.get('요');
  const sample = verses.find(v => v.book === john && v.chapter === 3 && v.from === 16)?.text ?? '';
  const version = /저를\s*믿는/.test(sample) ? '개역한글' : /그를\s*믿는.*않고/.test(sample) ? '개역개정' : null;
  return { version, verses };
}

/** verses 는 해당 책에서 범위에 걸친 장들의 절(순서대로) */
export function findVerses(verses: BibleVerse[], range: BibleRange): BibleRangeResult {
  const name = BIBLE_BOOKS[range.book];
  const { fromChapter, from, toChapter, to } = range;
  if (toChapter < fromChapter || (toChapter === fromChapter && to !== null && to < from)) {
    return { paragraphs: [], missing: [`${name} ${fromChapter}:${from}-${toChapter === fromChapter ? '' : `${toChapter}:`}${to ?? ''}`], truncated: false };
  }
  const picked: BibleVerse[] = [];
  const missing: string[] = [];
  for (let chapter = fromChapter; chapter <= toChapter && picked.length <= MAX_VERSES; chapter++) {
    const inChapter = verses.filter(v => v.chapter === chapter);
    if (inChapter.length === 0) {
      missing.push(`${name} ${chapter}장`);
      break;
    }
    const start = chapter === fromChapter ? from : 1;
    const end = chapter === toChapter && to !== null ? to : Math.max(...inChapter.map(v => v.to));
    const found = inChapter.filter(v => v.to >= start && v.from <= end);
    for (let n = start; n <= end; n++) {
      if (!found.some(v => v.from <= n && n <= v.to)) missing.push(`${name} ${chapter}:${n}`);
    }
    picked.push(...found);
  }
  const crossing = fromChapter !== toChapter;
  return {
    paragraphs: picked.slice(0, MAX_VERSES).map(v => `${crossing ? `${v.chapter}:` : ''}${v.from}${v.to > v.from ? `-${v.to}` : ''} ${v.text}`),
    missing,
    truncated: picked.length > MAX_VERSES,
  };
}
