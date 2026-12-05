/** 가입 링크 문자 — 인스타 앱에서 본 사람이 나중에 PC·휴대폰에서 이어서 가입하도록 링크를 보내 둔다 */

/** 문자 링크로 돌아온 방문은 utm_source=sms 라 전환 분석에서 '가입 링크 문자' 경로로 따로 잡힌다 */
export const SIGNUP_LINK_URL = 'https://everychurch.co.kr/signup?utm_source=sms&utm_medium=signup_link';
export const SIGNUP_LINK_SUBJECT = '[온교회] 가입 링크';

/** 남의 번호로 문자를 계속 보내지 못하게 한국 날짜 기준 하루 한도를 둔다 */
export const SIGNUP_LINK_LIMITS = { perPhone: 2, perIp: 5, perDay: 200 } as const;

/** 휴대폰 번호만 받는다(숫자만 남겨 010 은 11자리, 011·016~019 는 10~11자리). 아니면 null */
export function normalizeMobile(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  return /^010\d{8}$|^01[16789]\d{7,8}$/.test(digits) ? digits : null;
}

/** 입력한 글자를 문자에 넣지 않는다 — 남에게 원하는 문구를 보내는 통로가 되지 않게 고정 문구만 쓴다 */
export function buildSignupLinkSms(): string {
  return `[온교회] 교회 홈페이지 만들기\n아래 링크에서 이어서 가입하실 수 있어요. PC에서 열면 더 편합니다.\n${SIGNUP_LINK_URL}`;
}

/** 한국 날짜(YYYY-MM-DD) — 하루 한도 키에 쓴다 */
export function kstDay(now: number): string {
  return new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
}
