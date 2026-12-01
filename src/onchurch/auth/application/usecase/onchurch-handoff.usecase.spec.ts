import { createHash } from 'crypto';
import { OnchurchHandoffUseCase } from '@/onchurch/auth/application/usecase/onchurch-handoff.usecase';
import { OnchurchHandoffInvalid, OnchurchHandoffNotAllowed } from '@/onchurch/auth/domain/exception/onchurch-auth.exception';

/**
 * 관리자 페이지(everychurch.co.kr) ↔ 교회 자체 도메인 로그인 이어주기
 * 교회: 90 chambit(chambit.org, 소유자 1) · 91 other(other.org, 소유자 9) · 92 plain(자체 도메인 없음, 소유자 1)
 * 계정: 1 chambit 소유자(owner) · 2 chambit 성도(member) · 3 다른 교회 성도
 * 기대:
 * - 로그인 세션이 있고 그 교회 계정일 때만, 정해진 출발 도메인에서만 코드를 준다. 관리자 페이지로는 관리자 계정만
 * - 코드는 60초 동안 한 번만, 정해진 도착 도메인에서, 비밀값(verifier)이 맞을 때만 쓸 수 있다
 * - 쓰는 시점에 소속·도메인을 다시 확인한다. 코드 원문은 저장하지 않는다
 */
const ROOT = 'https://everychurch.co.kr';
const SITE = 'https://chambit.org';
const VERIFIER = 'v'.repeat(43);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');
const FUTURE = new Date(Date.now() + 86_400_000);

function build() {
  const users: any[] = [
    { id: 1, role: 'owner', churchId: null },
    { id: 2, role: 'member', churchId: 90 },
    { id: 3, role: 'member', churchId: 91 },
  ];
  const churches: any[] = [
    { id: 90, slug: 'chambit', ownerId: 1, customDomain: ' Chambit.org ' },
    { id: 91, slug: 'other', ownerId: 9, customDomain: 'other.org' },
    { id: 92, slug: 'plain', ownerId: 1, customDomain: null },
  ];
  const sessions: any[] = [1, 2, 3].map(userId => ({ userId, refreshToken: `r${userId}`, refreshTokenExpiresIn: FUTURE }));
  const store = new Map<string, { value: any; ttl: number }>();
  const create = jest.fn(async ({ userId }: { userId: number }) => ({ accessToken: `new-${userId}` }));
  const useCase = new OnchurchHandoffUseCase(
    {
      findOneOrThrowById: async (id: number) => {
        const user = users.find(u => u.id === id);
        if (!user) throw new Error('no user');
        return user;
      },
    } as any,
    {
      create,
      findSession: async (userId: number, refreshToken: string) => sessions.find(s => s.userId === userId && s.refreshToken === refreshToken) ?? null,
    } as any,
    {
      findBySlug: async (slug: string) => churches.find(c => c.slug === slug) ?? null,
      findById: async (id: number) => churches.find(c => c.id === id) ?? null,
    } as any,
    {
      setValue: async ({ key, value, ttl }: any) => void store.set(key, { value, ttl }),
      takeByKey: async (key: string) => {
        const hit = store.get(key);
        store.delete(key);
        return hit?.value ?? null;
      },
    } as any,
  );
  const issue = (over: object = {}) =>
    useCase.issue({ userId: 1, refreshToken: 'r1', churchSlug: 'chambit', target: 'church', challenge: CHALLENGE, origin: ROOT, ...over });
  const redeem = (code: string, over: object = {}) => useCase.redeem({ code, verifier: VERIFIER, origin: SITE, ...over });
  return { issue, redeem, create, store, users, churches, sessions };
}

describe('OnchurchHandoffUseCase', () => {
  it('관리자 페이지에서 교회 도메인으로 로그인을 이어 준다', async () => {
    const t = build();
    const code = await t.issue();
    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await t.redeem(code)).toEqual({ accessToken: 'new-1' });
  });

  it('교회 도메인에서 관리자 페이지로 로그인을 이어 준다', async () => {
    const t = build();
    const code = await t.issue({ target: 'admin', origin: SITE });
    expect(await t.redeem(code, { origin: ROOT })).toEqual({ accessToken: 'new-1' });
  });

  it('성도는 교회 도메인으로만 이어지고 관리자 페이지로는 갈 수 없다', async () => {
    const t = build();
    expect(await t.redeem(await t.issue({ userId: 2, refreshToken: 'r2' }))).toEqual({ accessToken: 'new-2' });
    await expect(t.issue({ userId: 2, refreshToken: 'r2', target: 'admin', origin: SITE })).rejects.toThrow(OnchurchHandoffNotAllowed);
  });

  it('코드는 60초만 저장하고 원문은 남기지 않는다', async () => {
    const t = build();
    const code = await t.issue();
    const [[key, saved]] = [...t.store];
    expect(saved.ttl).toBe(60);
    expect(key + JSON.stringify(saved.value)).not.toContain(code);
  });

  it('코드는 한 번만 쓸 수 있고, 비밀값이 틀려도 바로 없어진다', async () => {
    const t = build();
    const used = await t.issue();
    await t.redeem(used);
    await expect(t.redeem(used)).rejects.toThrow(OnchurchHandoffInvalid);
    const stolen = await t.issue();
    await expect(t.redeem(stolen, { verifier: 'x'.repeat(43) })).rejects.toThrow(OnchurchHandoffInvalid);
    await expect(t.redeem(stolen)).rejects.toThrow(OnchurchHandoffInvalid);
    expect(t.create).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, 'https://evil.com', 'https://other.org', 'http://chambit.org', ROOT])('도착 도메인이 %s 이면 쓸 수 없다', async origin => {
    const t = build();
    await expect(t.redeem(await t.issue(), { origin })).rejects.toThrow(OnchurchHandoffInvalid);
    expect(t.create).not.toHaveBeenCalled();
  });

  it.each([undefined, 'https://evil.com', SITE])('출발 도메인이 %s 이면 교회 도메인용 코드를 주지 않는다', async origin => {
    await expect(build().issue({ origin })).rejects.toThrow(OnchurchHandoffNotAllowed);
  });

  it('다른 교회 계정·자체 도메인이 없는 교회·없는 교회면 코드를 주지 않는다', async () => {
    await expect(build().issue({ userId: 3, refreshToken: 'r3' })).rejects.toThrow(OnchurchHandoffNotAllowed);
    await expect(build().issue({ churchSlug: 'plain' })).rejects.toThrow(OnchurchHandoffNotAllowed);
    await expect(build().issue({ churchSlug: 'none' })).rejects.toThrow(OnchurchHandoffNotAllowed);
  });

  it('로그인 세션이 없거나 남의 것이거나 만료됐으면 코드를 주지 않는다', async () => {
    const t = build();
    await expect(t.issue({ refreshToken: 'none' })).rejects.toThrow(OnchurchHandoffNotAllowed);
    await expect(t.issue({ refreshToken: 'r2' })).rejects.toThrow(OnchurchHandoffNotAllowed);
    t.sessions[0].refreshTokenExpiresIn = new Date(Date.now() - 1000);
    await expect(t.issue()).rejects.toThrow(OnchurchHandoffNotAllowed);
  });

  it('코드를 받은 뒤 소속이나 도메인이 바뀌면 쓸 수 없다', async () => {
    const a = build();
    const codeA = await a.issue({ userId: 2, refreshToken: 'r2' });
    a.users[1].churchId = 91;
    await expect(a.redeem(codeA)).rejects.toThrow(OnchurchHandoffInvalid);
    const b = build();
    const codeB = await b.issue();
    b.churches[0].customDomain = 'new.org';
    await expect(b.redeem(codeB)).rejects.toThrow(OnchurchHandoffInvalid);
  });
});
