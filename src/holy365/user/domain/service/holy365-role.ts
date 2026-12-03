/**
 * 홀리365 사용자 역할 — 승인된 사람만 쓸 수 있다.
 * pending: 소셜로 처음 들어오면 계정은 만들어지지만 관리자가 승인하기 전까지 로그인이 막힌다.
 * user: 승인된 사용자. admin: 승인·해제를 할 수 있다.
 */
export enum HOLY365_ROLE {
  PENDING = 'pending',
  USER = 'user',
  ADMIN = 'admin',
}

const ROLES: string[] = Object.values(HOLY365_ROLE);

export function isRole(value: unknown): value is HOLY365_ROLE {
  return typeof value === 'string' && ROLES.includes(value);
}

export function canSignIn(role: unknown): boolean {
  return role === HOLY365_ROLE.USER || role === HOLY365_ROLE.ADMIN;
}

/** 환경변수 HOLY365_ADMIN_EMAILS (쉼표 구분) — 이 이메일로 로그인하면 자동으로 admin (첫 관리자를 만드는 방법) */
export function adminEmailsOf(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map(email => email.trim().toLowerCase())
    .filter(Boolean);
}

export function roleOnSignIn(current: string, email: string | null, adminEmails: string[]): HOLY365_ROLE {
  if (email && adminEmails.includes(email.toLowerCase())) return HOLY365_ROLE.ADMIN;

  return isRole(current) ? current : HOLY365_ROLE.PENDING;
}
