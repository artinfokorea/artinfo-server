import { Eta, remainingText } from '@/onchurch/site-import/site-eta';

describe('remainingText', () => {
  it('분·시간으로 어림한다', () => {
    expect(remainingText(0)).toBe('1분 안에 끝나요');
    expect(remainingText(50_000)).toBe('1분 안에 끝나요');
    expect(remainingText(61_000)).toBe('약 2분 남음');
    expect(remainingText(12 * 60_000)).toBe('약 12분 남음');
    expect(remainingText(60 * 60_000)).toBe('약 1시간 남음');
    expect(remainingText(70 * 60_000)).toBe('약 1시간 10분 남음');
  });
});

describe('Eta', () => {
  it('처음엔 예상 속도로, 5개 이상 처리하면 실제 속도로 계산한다', () => {
    let t = 0;
    const eta = new Eta(100, 1000, () => t);
    expect(eta.remainingMs(0)).toBe(100_000);
    expect(eta.remainingMs(4)).toBe(96_000);
    t = 30_000; // 10개에 30초 → 개당 3초
    expect(eta.remainingMs(10)).toBe(270_000);
    expect(eta.text(10)).toBe('약 5분 남음');
  });

  it('다 했으면 0', () => {
    expect(new Eta(3, 1000, () => 0).remainingMs(3)).toBe(0);
  });
});
