import { buildReportRows, FinanceInputError, monthRange, parseEntryInput, parseYear } from '@/onchurch/finance/finance-entry';

const base = { kind: 'income', date: '2026-12-06', category: '십일조', amount: 100000 };

describe('parseEntryInput', () => {
  it('바른 입력은 다듬어서 돌려준다', () => {
    expect(parseEntryInput({ ...base, category: ' 십일조 ', person: ' 김은혜 ', saintId: 3, method: '계좌이체', memo: '  ' })).toEqual({
      kind: 'income',
      date: '2026-12-06',
      category: '십일조',
      amount: 100000,
      person: '김은혜',
      saintId: 3,
      method: '계좌이체',
      memo: null,
    });
  });

  it('금액은 쉼표·원이 붙은 글자도 받는다', () => {
    expect(parseEntryInput({ ...base, amount: '1,250,000원' }).amount).toBe(1250000);
  });

  it('이름이 비면 성도 연결도 지운다', () => {
    expect(parseEntryInput({ ...base, person: '', saintId: 3 }).saintId).toBeNull();
  });

  it.each([
    [{ ...base, kind: 'gift' }, '수입인지 지출인지 골라 주세요.'],
    [{ ...base, date: '2026-02-30' }, '날짜가 올바르지 않아요.'],
    [{ ...base, date: '2026-2-3' }, '날짜가 올바르지 않아요.'],
    [{ ...base, category: '  ' }, '항목을 골라 주세요.'],
    [{ ...base, amount: 0 }, '금액은 1원 이상 1조 원 미만으로 적어 주세요.'],
    [{ ...base, amount: 10.5 }, '금액은 1원 이상 1조 원 미만으로 적어 주세요.'],
    [{ ...base, amount: 1_000_000_000_000 }, '금액은 1원 이상 1조 원 미만으로 적어 주세요.'],
    [{ ...base, method: '수표' }, '결제 방법이 올바르지 않아요.'],
    [{ ...base, memo: 'a'.repeat(501) }, '메모는 500자까지 적을 수 있어요.'],
  ])('잘못된 입력 %#', (input, message) => {
    expect(() => parseEntryInput(input)).toThrow(new FinanceInputError(message));
  });
});

describe('monthRange · parseYear', () => {
  it('12월은 다음 해 1월 1일까지', () => {
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2027-01-01' });
    expect(monthRange('2026-03')).toEqual({ from: '2026-03-01', to: '2026-04-01' });
  });
  it('잘못된 달·연도', () => {
    expect(() => monthRange('2026-13')).toThrow('달이 올바르지 않아요.');
    expect(() => parseYear('abc')).toThrow('연도가 올바르지 않아요.');
    expect(parseYear('2026')).toBe(2026);
  });
});

describe('buildReportRows', () => {
  it('항목별로 12달을 채우고 설정한 항목 순서를 따른다', () => {
    const rows = buildReportRows(
      [
        { kind: 'expense', category: '관리비', month: 1, total: 300 },
        { kind: 'income', category: '감사헌금', month: 2, total: 50 },
        { kind: 'income', category: '십일조', month: 1, total: 1000 },
        { kind: 'income', category: '십일조', month: 12, total: 2000 },
        { kind: 'income', category: '바자회', month: 5, total: 70 },
      ],
      { income: ['십일조', '감사헌금'], expense: ['관리비'] },
    );
    expect(rows.map(r => r.category)).toEqual(['십일조', '감사헌금', '바자회', '관리비']);
    expect(rows[0].months).toEqual([1000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2000]);
    expect(rows[0].total).toBe(3000);
  });
});
