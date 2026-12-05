import { buildSignupLinkSms, kstDay, normalizeMobile } from '@/onchurch/landing-stats/signup-link';

describe('가입 링크 문자', () => {
  it('휴대폰 번호는 숫자만 남기고, 휴대폰이 아니면 거절한다', () => {
    expect(normalizeMobile('010-1234-5678')).toBe('01012345678');
    expect(normalizeMobile(' 011 234 5678 ')).toBe('0112345678');
    expect(normalizeMobile('02-123-4567')).toBeNull();
    expect(normalizeMobile('010-1234-567')).toBeNull();
    expect(normalizeMobile('010123456789')).toBeNull();
    expect(normalizeMobile(1012345678)).toBeNull();
  });

  it('문자는 고정 문구와 utm 이 붙은 가입 주소', () => {
    expect(buildSignupLinkSms()).toBe(
      '[온교회] 교회 홈페이지 만들기\n아래 링크에서 이어서 가입하실 수 있어요. PC에서 열면 더 편합니다.\nhttps://everychurch.co.kr/signup?utm_source=sms&utm_medium=signup_link',
    );
  });

  it('하루 한도는 한국 날짜로 나눈다', () => {
    expect(kstDay(Date.parse('2026-12-05T14:59:59Z'))).toBe('2026-12-05');
    expect(kstDay(Date.parse('2026-12-05T15:00:00Z'))).toBe('2026-12-06');
  });
});
