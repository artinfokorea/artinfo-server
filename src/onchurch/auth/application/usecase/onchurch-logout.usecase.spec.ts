import { OnchurchLogoutUseCase } from '@/onchurch/auth/application/usecase/onchurch-logout.usecase';

/**
 * 로그아웃 — 관리자 페이지(everychurch.co.kr)와 교회 자체 도메인은 쿠키가 따로라 양쪽에서 각각 세션을 끝낸다
 * 세션: a1·a2 = 사용자 1(두 도메인에 각각 로그인), b1 = 사용자 2
 * 기대:
 * - 로그아웃하면 그 세션만 끝나고, 60초 동안 한 번 쓸 수 있는 확인값을 준다. 원문은 저장하지 않는다
 * - 확인값으로는 같은 사용자의 세션만 끝낼 수 있다(남을 로그아웃시키는 링크 방지)
 * - 이미 끝났거나 없는 세션이면 확인값을 주지 않고, 오류도 내지 않는다
 */
function build() {
  const active = new Map<string, number>([
    ['a1', 1],
    ['a2', 1],
    ['b1', 2],
  ]);
  const store = new Map<string, { value: any; ttl: number }>();
  const deleted: string[] = [];
  const useCase = new OnchurchLogoutUseCase(
    {
      findActiveSession: async (refreshToken: string) => (active.has(refreshToken) ? { userId: active.get(refreshToken) } : null),
      revokeSession: async (refreshToken: string) => void active.delete(refreshToken),
    } as any,
    {
      setValue: async ({ key, value, ttl }: any) => void store.set(key, { value, ttl }),
      takeByKey: async (key: string) => {
        const hit = store.get(key);
        store.delete(key);
        return hit?.value ?? null;
      },
      delete: async (key: string) => void deleted.push(key),
    } as any,
  );
  return { useCase, active, store, deleted };
}

describe('OnchurchLogoutUseCase', () => {
  it('그 세션만 끝내고, 60초짜리 확인값을 원문 없이 저장한다', async () => {
    const t = build();
    const ticket = await t.useCase.logout('a1');
    expect(ticket).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect([...t.active.keys()]).toEqual(['a2', 'b1']);
    expect([...t.store.values()]).toEqual([{ value: { userId: 1 }, ttl: 60 }]);
    expect([...t.store.keys()][0]).not.toContain(ticket);
    expect(t.deleted).toEqual(['ONCHURCH:REFRESH_RESULT=a1']);
  });

  it('없거나 끝난 세션이면 확인값 없이 끝난다', async () => {
    const t = build();
    expect(await t.useCase.logout('none')).toBeNull();
    await t.useCase.logout('a1');
    expect(await t.useCase.logout('a1')).toBeNull();
    expect(t.active.size).toBe(2);
  });

  it('확인값으로 다른 도메인의 같은 계정을 로그아웃한다. 한 번만 쓸 수 있다', async () => {
    const t = build();
    const ticket = (await t.useCase.logout('a1'))!;
    expect(await t.useCase.logoutPeer(ticket, 'a2')).toBe(true);
    expect([...t.active.keys()]).toEqual(['b1']);
    t.active.set('a3', 1);
    expect(await t.useCase.logoutPeer(ticket, 'a3')).toBe(false);
    expect(t.active.has('a3')).toBe(true);
  });

  it('다른 계정의 세션은 끝내지 않는다', async () => {
    const t = build();
    const ticket = (await t.useCase.logout('a1'))!;
    expect(await t.useCase.logoutPeer(ticket, 'b1')).toBe(false);
    expect(t.active.has('b1')).toBe(true);
  });
});
