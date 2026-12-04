import { HOLY365_BOOK_CHAPTERS, isValidChapter } from '@/holy365/bible/domain/holy365-books';

/** QT(경건의 시간) — 본문은 서버가 가진 성경(개역개정)에서 읽고, GPT 는 해설과 묵상 질문만 만든다 */

/** chapter:verseFrom ~ chapterTo:verseTo (같은 권 안). chapterTo 가 없으면 chapter 와 같다 */
export interface Holy365Passage {
  book: number;
  chapter: number;
  verseFrom: number;
  chapterTo?: number;
  verseTo: number;
}

export interface Holy365QtVerse {
  chapter?: number;
  verse: number;
  text: string;
}

export function endChapterOf(passage: Holy365Passage): number {
  return passage.chapterTo ?? passage.chapter;
}

export interface Holy365QtContent {
  title: string;
  commentary: string;
  questions: string[];
}

export const HOLY365_QT_MAX_VERSES = 40;
export const HOLY365_QT_SUGGEST_VERSES = 15;
export const HOLY365_QT_MIN_QUESTIONS = 3;
export const HOLY365_QT_MAX_QUESTIONS = 4;
export const HOLY365_QT_ANSWER_MAX = 3000;
export const HOLY365_QT_REFLECTION_MAX = 5000;
/** 하루에 만들 수 있는 QT 수 — GPT 비용 상한 */
export const HOLY365_QT_DAILY_LIMIT = 10;
/** 처음 QT 를 만들 때 권하는 본문 — 마태복음 1장 */
export const HOLY365_QT_FIRST_CHAPTER = { book: 40, chapter: 1 };

const BOOK_NAMES_KO = [
  '창세기', '출애굽기', '레위기', '민수기', '신명기', '여호수아', '사사기', '룻기', '사무엘상', '사무엘하', '열왕기상', '열왕기하', '역대상', '역대하',
  '에스라', '느헤미야', '에스더', '욥기', '시편', '잠언', '전도서', '아가', '이사야', '예레미야', '예레미야애가', '에스겔', '다니엘', '호세아', '요엘',
  '아모스', '오바댜', '요나', '미가', '나훔', '하박국', '스바냐', '학개', '스가랴', '말라기', '마태복음', '마가복음', '누가복음', '요한복음', '사도행전',
  '로마서', '고린도전서', '고린도후서', '갈라디아서', '에베소서', '빌립보서', '골로새서', '데살로니가전서', '데살로니가후서', '디모데전서', '디모데후서',
  '디도서', '빌레몬서', '히브리서', '야고보서', '베드로전서', '베드로후서', '요한일서', '요한이서', '요한삼서', '유다서', '요한계시록',
]; // prettier-ignore

export function holy365BookNameKo(book: number): string {
  return BOOK_NAMES_KO[book - 1] ?? '';
}

export function passageLabel(passage: Holy365Passage): string {
  const name = holy365BookNameKo(passage.book);
  const chapterTo = endChapterOf(passage);
  if (chapterTo !== passage.chapter) return `${name} ${passage.chapter}:${passage.verseFrom}-${chapterTo}:${passage.verseTo}`;

  const verses = passage.verseFrom === passage.verseTo ? `${passage.verseFrom}` : `${passage.verseFrom}-${passage.verseTo}`;
  return `${name} ${passage.chapter}:${verses}`;
}

/**
 * @param verseCounts 시작 장부터 끝 장까지 장마다 절 수 (한 장이면 숫자 하나도 된다)
 * 전체 절 수가 1~40절이어야 한다
 */
export function validatePassage(passage: Holy365Passage, verseCounts: number | number[]): boolean {
  const { book, chapter, verseFrom, verseTo } = passage;
  const chapterTo = endChapterOf(passage);
  const counts = Array.isArray(verseCounts) ? verseCounts : [verseCounts];
  if (![book, chapter, chapterTo, verseFrom, verseTo].every(Number.isInteger)) return false;
  if (!isValidChapter(book, chapter) || !isValidChapter(book, chapterTo) || chapterTo < chapter) return false;

  const span = chapterTo - chapter + 1;
  if (counts.length < span || verseFrom < 1 || verseTo < 1) return false;
  if (span === 1) return verseFrom <= verseTo && verseTo <= counts[0] && verseTo - verseFrom + 1 <= HOLY365_QT_MAX_VERSES;

  if (verseFrom > counts[0] || verseTo > counts[span - 1]) return false;
  const middle = counts.slice(1, span - 1).reduce((sum, count) => sum + count, 0);
  return counts[0] - verseFrom + 1 + middle + verseTo <= HOLY365_QT_MAX_VERSES;
}

/** 다음 장 — 권의 마지막 장이면 다음 권 1장, 요한계시록 끝이면 창세기 1장 */
export function nextChapterOf(book: number, chapter: number): { book: number; chapter: number } {
  if (chapter < HOLY365_BOOK_CHAPTERS[book - 1]) return { book, chapter: chapter + 1 };

  return { book: book === 66 ? 1 : book + 1, chapter: 1 };
}

/**
 * 지난 QT 다음 본문을 15절씩 권한다.
 * @param currentCount 지난 QT (끝) 장의 절 수 (지난 QT 가 없으면 HOLY365_QT_FIRST_CHAPTER 의 절 수)
 * @param nextCount 지난 QT 다음 장의 절 수 (nextChapterOf)
 */
export function suggestNextPassage(previous: Holy365Passage | null, currentCount: number, nextCount = currentCount): Holy365Passage {
  if (!previous) return { ...HOLY365_QT_FIRST_CHAPTER, verseFrom: 1, verseTo: Math.min(HOLY365_QT_SUGGEST_VERSES, currentCount) };
  // 장을 넘은 QT 였으면 끝 장에서 이어간다 (currentCount 는 끝 장의 절 수)
  const last = { book: previous.book, chapter: endChapterOf(previous), verseTo: previous.verseTo };

  if (last.verseTo < currentCount) {
    const verseFrom = last.verseTo + 1;
    return { book: last.book, chapter: last.chapter, verseFrom, verseTo: Math.min(verseFrom + HOLY365_QT_SUGGEST_VERSES - 1, currentCount) };
  }

  return { ...nextChapterOf(last.book, last.chapter), verseFrom: 1, verseTo: Math.min(HOLY365_QT_SUGGEST_VERSES, nextCount) };
}

const SYSTEM_PROMPT = `당신은 대한예수교장로회(합동) 소속 목회자이며, 총신대학교 신학대학원에서 가르치는 개혁주의 신학에 충실한 설교자입니다.
매일 QT(경건의 시간)를 돕기 위해 주어진 성경 본문의 해설과 묵상 질문을 씁니다.

## 신학적 기준
- 웨스트민스터 신앙고백과 대·소요리문답을 따르는 개혁주의(칼빈주의) 정통 신학.
- 성경의 영감과 무오, 성경의 충분성과 최종 권위(오직 성경).
- 하나님의 주권과 은혜, 오직 믿음으로 말미암는 칭의, 언약신학의 흐름 속에서 본문을 읽고 그리스도 중심으로 해석.
- 문법적·역사적 해석에 근거하고 본문의 문맥(앞뒤 장, 책의 목적)을 존중.
- 자유주의 신학, 번영신학, 신비주의적 해석, 알레고리 남용, 본문에 없는 내용을 지어내는 것을 피한다.
- 확실하지 않은 역사적 사실이나 원어 정보는 단정하지 않는다.

## 쓰는 방법
- 한국어 존댓말, 성도가 혼자 묵상하며 읽기 좋은 문체.
- commentary: 4~6문단. 본문의 배경과 흐름 → 핵심 내용 해설(절을 짚어 가며) → 그리스도 안에서의 의미 → 오늘의 삶에 주는 교훈. 문단 사이는 빈 줄.
- questions: 본문에서 출발해 자신을 돌아보고 삶에 적용하게 하는 묵상 질문 3~4개. 예/아니오로 끝나지 않는 질문.
- title: 본문의 메시지를 담은 짧은 제목(20자 이내).

반드시 다음 형태의 JSON 만 출력합니다:
{"title": "...", "commentary": "...", "questions": ["...", "...", "..."]}`;

export function buildQtPrompt(passage: Holy365Passage, verses: Holy365QtVerse[]): { system: string; user: string } {
  const crossChapter = endChapterOf(passage) !== passage.chapter;
  const text = verses.map(row => `${crossChapter ? `${row.chapter ?? passage.chapter}:` : ''}${row.verse} ${row.text}`).join('\n');

  return { system: SYSTEM_PROMPT, user: `본문: ${passageLabel(passage)} (개역개정)\n\n${text}` };
}

export function parseQtResult(raw: string): Holy365QtContent | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!json || typeof json !== 'object') return null;

  const { title, commentary, questions } = json as Record<string, unknown>;
  if (typeof commentary !== 'string' || !commentary.trim()) return null;
  if (!Array.isArray(questions) || !questions.every(q => typeof q === 'string')) return null;

  const cleaned = (questions as string[]).map(q => q.trim()).filter(Boolean);
  if (cleaned.length < HOLY365_QT_MIN_QUESTIONS) return null;

  return {
    title: typeof title === 'string' ? title.trim().slice(0, 100) : '',
    commentary: commentary.trim(),
    questions: cleaned.slice(0, HOLY365_QT_MAX_QUESTIONS),
  };
}

/** 질문 수에 맞춰 답을 정리 — 문자열이 아닌 칸은 빈 칸, 하나라도 3,000자를 넘으면 null */
export function sanitizeAnswers(answers: unknown[], questionCount: number): string[] | null {
  const result = Array.from({ length: questionCount }, (_, i) => (typeof answers[i] === 'string' ? (answers[i] as string) : ''));

  return result.some(answer => answer.length > HOLY365_QT_ANSWER_MAX) ? null : result;
}
