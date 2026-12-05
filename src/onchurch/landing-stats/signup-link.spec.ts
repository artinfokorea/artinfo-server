import { buildSignupLinkSms, kstDay, normalizeMobile, phoneDigest } from '@/onchurch/landing-stats/signup-link';

describe('가입 링크 문자', () => {
  it('휴대폰 번호는 숫자만 남기고, 휴대폰이 아니면 거절한다', () => {
    expect(normalizeMobile('010-1234-5678')).toBe('01012345678');
    expect(normalizeMobile(' 011 234 5678 ')).toBe('0112345678');
    expect(normalizeMobile('02-123-4567')).toBeNull();
    expect(normalizeMobile('010-1234-567')).toBeNull();
    expect(normalizeMobile('010123456789')).toBeNull();
    expect(normalizeMobile(1012345678)).toBeNull();
  });

  it('문자는 고정 문구와 직접 칠 수 있는 짧은 주소', () => {
    expect(buildSignupLinkSms()).toBe(
      '[온교회] 교회 홈페이지 만들기\n\n아래 주소에서 이어서 가입하실 수 있어요.\n▶ everychurch.co.kr/join\n\nPC 주소창에 그대로 입력해도 됩니다.\n가입 후 7일 무료 체험, 이후 월 1만원',
    );
  });

  it('번호 확인값은 하이픈과 무관하게 같고, 비밀값이 다르면 달라진다', () => {
    const a = phoneDigest('010-1234-5678', 's');
    expect(a).toBe(phoneDigest('01012345678', 's'));
    expect(a).toHaveLength(32);
    expect(a).not.toContain('5678');
    expect(phoneDigest('01012345678', 'other')).not.toBe(a);
  });

  it('하루 한도는 한국 날짜로 나눈다', () => {
    expect(kstDay(Date.parse('2026-12-05T14:59:59Z'))).toBe('2026-12-05');
    expect(kstDay(Date.parse('2026-12-05T15:00:00Z'))).toBe('2026-12-06');
  });
});
