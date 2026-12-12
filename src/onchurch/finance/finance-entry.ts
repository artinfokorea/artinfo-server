/** 교회 재정 장부 — 입력 검사와 기본 항목 (DB·Nest 와 무관한 순수 함수) */

export type FinanceKind = 'income' | 'expense';

export const FINANCE_METHODS = ['현금', '계좌이체', '카드', '기타'] as const;
export type FinanceMethod = (typeof FINANCE_METHODS)[number];

export type FinanceEntryInput = {
  kind: FinanceKind;
  date: string;
  category: string;
  amount: number;
  person: string | null;
  saintId: number | null;
  method: FinanceMethod | null;
  memo: string | null;
};

/** 1조 원 미만. JS number 로 안전하게 더할 수 있는 범위 안이다. */
export const MAX_AMOUNT = 999_999_999_999;
export const MAX_BULK = 500;

export const DEFAULT_CATEGORIES: Record<FinanceKind, string[]> = {
  income: ['십일조', '주일헌금', '감사헌금', '선교헌금', '건축헌금', '절기헌금', '구제헌금', '기타수입'],
  expense: ['사례비', '선교비', '구제비', '교육비', '예배비', '관리비', '공과금', '행사비', '비품비', '기타지출'],
};

export class FinanceInputError extends Error {}

function fail(message: string): never {
  throw new FinanceInputError(message);
}

export function isFinanceKind(v: unknown): v is FinanceKind {
  return v === 'income' || v === 'expense';
}

export function isValidYmd(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** topic: '이름은', '메모는' 처럼 조사까지 붙인 말 */
function optText(v: unknown, max: number, topic: string): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') fail('입력이 올바르지 않아요.');
  const t = v.trim();
  if (!t) return null;
  if (t.length > max) fail(`${topic} ${max}자까지 적을 수 있어요.`);
  return t;
}

/** 화면에서 온 한 줄을 검사해 저장할 값으로 바꾼다. 잘못되면 FinanceInputError. */
export function parseEntryInput(raw: unknown): FinanceEntryInput {
  if (!raw || typeof raw !== 'object') fail('입력이 비어 있어요.');
  const r = raw as Record<string, unknown>;

  if (!isFinanceKind(r.kind)) fail('수입인지 지출인지 골라 주세요.');
  if (!isValidYmd(r.date)) fail('날짜가 올바르지 않아요.');

  const category = typeof r.category === 'string' ? r.category.trim() : '';
  if (!category) fail('항목을 골라 주세요.');
  if (category.length > 40) fail('항목 이름은 40자까지 적을 수 있어요.');

  const amount = typeof r.amount === 'string' ? Number(r.amount.replace(/[,\s원]/g, '')) : r.amount;
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > MAX_AMOUNT) {
    fail('금액은 1원 이상 1조 원 미만으로 적어 주세요.');
  }

  let saintId: number | null = null;
  if (r.saintId !== null && r.saintId !== undefined) {
    if (typeof r.saintId !== 'number' || !Number.isInteger(r.saintId) || r.saintId < 1) fail('성도 정보가 올바르지 않아요.');
    saintId = r.saintId;
  }

  let method: FinanceMethod | null = null;
  if (r.method !== null && r.method !== undefined && r.method !== '') {
    if (!FINANCE_METHODS.includes(r.method as FinanceMethod)) fail('결제 방법이 올바르지 않아요.');
    method = r.method as FinanceMethod;
  }

  const person = optText(r.person, 80, '이름은');
  return {
    kind: r.kind,
    date: r.date,
    category,
    amount,
    person,
    // 이름이 비면 성도 연결도 끊는다.
    saintId: person ? saintId : null,
    method,
    memo: optText(r.memo, 500, '메모는'),
  };
}

/** 'YYYY-MM' → [그 달 1일, 다음 달 1일) */
export function monthRange(month: unknown): { from: string; to: string } {
  if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) fail('달이 올바르지 않아요.');
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  if (y < 1900 || y > 2100 || m < 1 || m > 12) fail('달이 올바르지 않아요.');
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return { from: `${month}-01`, to: `${ny}-${String(nm).padStart(2, '0')}-01` };
}

export function parseYear(year: unknown): number {
  const y = typeof year === 'string' ? Number(year) : year;
  if (typeof y !== 'number' || !Number.isInteger(y) || y < 1900 || y > 2100) fail('연도가 올바르지 않아요.');
  return y;
}

export type ReportCell = { kind: FinanceKind; category: string; month: number; total: number };
export type ReportRow = { kind: FinanceKind; category: string; months: number[]; total: number };

/** (항목, 월) 합계 → 항목별 12달 표. 항목 순서는 order(설정한 항목 순서) → 나머지는 금액 큰 순. */
export function buildReportRows(cells: ReportCell[], order: Record<FinanceKind, string[]>): ReportRow[] {
  const map = new Map<string, ReportRow>();
  for (const c of cells) {
    const key = `${c.kind}\u0000${c.category}`;
    let row = map.get(key);
    if (!row) {
      row = { kind: c.kind, category: c.category, months: Array(12).fill(0), total: 0 };
      map.set(key, row);
    }
    row.months[c.month - 1] += c.total;
    row.total += c.total;
  }
  const rank = (r: ReportRow) => {
    const i = order[r.kind].indexOf(r.category);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...map.values()].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'income' ? -1 : 1;
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    return b.total - a.total;
  });
}
