import { createHmac } from 'crypto';

/** 가입 링크 문자 — 인스타 앱에서 본 사람이 나중에 PC·휴대폰에서 이어서 가입하도록 링크를 보내 둔다 */

/** 문자 링크로 돌아온 방문은 utm_source=sms 라 전환 분석에서 '가입 링크 문자' 경로로 따로 잡힌다 */
/** 보고 직접 칠 수 있게 짧은 주소 — 웹(next.config)이 /signup?utm_source=sms&utm_medium=signup_link 로 보낸다 */
export const SIGNUP_LINK_URL = 'everychurch.co.kr/join';
export const SIGNUP_LINK_SUBJECT = '[온교회] 가입 링크';

/** 남의 번호로 문자를 계속 보내지 못하게 한국 날짜 기준 하루 한도를 둔다 */
export const SIGNUP_LINK_LIMITS = { perPhone: 2, perIp: 5, perDay: 200 } as const;

/** 문자 받은 번호로 나중에 가입했는지 확인하려고 번호 대신 되돌릴 수 없는 값만 이 기간 남긴다 */
export const SIGNUP_LINK_KEEP_DAYS = 60;

/** 휴대폰 번호만 받는다(숫자만 남겨 010 은 11자리, 011·016~019 는 10~11자리). 아니면 null */
export function normalizeMobile(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  return /^010\d{8}$|^01[16789]\d{7,8}$/.test(digits) ? digits : null;
}

/** 입력한 글자를 문자에 넣지 않는다 — 남에게 원하는 문구를 보내는 통로가 되지 않게 고정 문구만 쓴다 */
export function buildSignupLinkSms(): string {
  return [
    '[온교회] 교회 홈페이지 만들기',
    '',
    '아래 주소에서 이어서 가입하실 수 있어요.',
    `▶ ${SIGNUP_LINK_URL}`,
    '',
    'PC 주소창에 그대로 입력해도 됩니다.',
    '가입 후 7일 무료 체험, 이후 월 1만원',
  ].join('\n');
}

/** 한국 날짜(YYYY-MM-DD) — 하루 한도 키에 쓴다 */
export function kstDay(now: number): string {
  return new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** 번호(숫자만)를 비밀값으로 HMAC — 같은 번호면 같은 값, 값만으로는 번호를 알 수 없다 */
export function phoneDigest(phone: string, secret: string): string {
  return createHmac('sha256', secret).update(phone.replace(/\D/g, '')).digest('hex').slice(0, 32);
}
