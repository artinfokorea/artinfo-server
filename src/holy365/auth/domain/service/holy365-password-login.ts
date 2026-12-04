/** 아이디 · 비밀번호 로그인 — 아이디 정리와 비밀번호 대입 막기 */

export const HOLY365_LOGIN_MAX_FAILS = 5;
export const HOLY365_LOGIN_LOCK_MS = 15 * 60 * 1000;

export function normalizeLoginId(value: string | undefined | null): string | null {
  const id = (value ?? '').trim().toLowerCase();

  return id && id.length <= 30 ? id : null;
}

/** 같은 아이디로 5번 틀리면 15분 잠금 — 서버 메모리에만 둔다 (재시작하면 풀린다) */
export class Holy365LoginThrottle {
  private readonly fails = new Map<string, { count: number; lockedUntil: number }>();

  isLocked(loginId: string, now: number): boolean {
    const entry = this.fails.get(loginId);

    return !!entry && entry.lockedUntil > now;
  }

  fail(loginId: string, now: number): void {
    const entry = this.fails.get(loginId);
    // 잠금이 풀렸으면 처음부터 다시 센다
    const count = entry && !(entry.lockedUntil && entry.lockedUntil <= now) ? entry.count + 1 : 1;
    this.fails.set(loginId, { count, lockedUntil: count >= HOLY365_LOGIN_MAX_FAILS ? now + HOLY365_LOGIN_LOCK_MS : 0 });
  }

  succeed(loginId: string): void {
    this.fails.delete(loginId);
  }
}
