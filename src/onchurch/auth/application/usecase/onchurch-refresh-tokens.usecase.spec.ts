import { JwtService } from '@nestjs/jwt';
import { OnchurchRefreshTokensUseCase } from '@/onchurch/auth/application/usecase/onchurch-refresh-tokens.usecase';
import { OnchurchSessionExpired } from '@/onchurch/auth/domain/exception/onchurch-auth.exception';

/**
 * 토큰 재발급
 * 기대:
 * - refresh 토큰의 세션이 살아 있으면, access 토큰이 예전 것이어도 그 세션의 사용자로 재발급한다
 *   (앱과 웹, 여러 탭이 서로 다른 access 토큰을 들고 있을 수 있다)
 * - 로그아웃·만료·위조된 refresh 토큰은 401 → 웹이 남은 쿠키를 지운다
 * - DB 장애 같은 일시적인 오류는 401 로 바꾸지 않는다 → 웹이 로그인을 유지한다
 */
const KEY = 'test-key';
const jwt = new JwtService({});
const sign = (expiresIn: number) => jwt.sign({}, { privateKey: KEY, expiresIn });

function build(session: { userId: number } | null | Error) {
  const store = new Map<string, any>();
  const renewAccessToken = jest.fn(async (user: any) => ({ accessToken: `renewed-${user.id}` }));
  const renewTokens = jest.fn(async (user: any) => ({ accessToken: `rotated-${user.id}` }));
  const useCase = new OnchurchRefreshTokensUseCase(
    { findOneOrThrowById: async (id: number) => ({ id }) } as any,
    {
      findActiveSession: async () => {
        if (session instanceof Error) throw session;
        return session;
      },
      renewAccessToken,
      renewTokens,
    } as any,
    {
      getByKey: async (key: string) => store.get(key) ?? null,
      setValue: async ({ key, value }: any) => void store.set(key, value),
      acquireLock: async () => true,
      delete: async () => undefined,
    } as any,
    jwt,
  );
  return { useCase, renewAccessToken, renewTokens };
}

describe('OnchurchRefreshTokensUseCase', () => {
  const before = process.env['JWT_TOKEN_KEY'];
  beforeAll(() => {
    process.env['JWT_TOKEN_KEY'] = KEY;
  });
  afterAll(() => {
    if (before === undefined) delete process.env['JWT_TOKEN_KEY'];
    else process.env['JWT_TOKEN_KEY'] = before;
  });

  it('access 토큰과 상관없이 세션의 사용자로 재발급한다', async () => {
    const t = build({ userId: 7 });
    expect(await t.useCase.execute(sign(86400))).toEqual({ accessToken: 'renewed-7' });
    expect(t.renewTokens).not.toHaveBeenCalled();
  });

  it('refresh 토큰이 한 시간 안에 만료되면 함께 바꾼다', async () => {
    const t = build({ userId: 7 });
    expect(await t.useCase.execute(sign(600))).toEqual({ accessToken: 'rotated-7' });
  });

  it('로그아웃한 세션·만료된 토큰·위조된 토큰은 401', async () => {
    await expect(build(null).useCase.execute(sign(86400))).rejects.toThrow(OnchurchSessionExpired);
    await expect(build({ userId: 7 }).useCase.execute(sign(-10))).rejects.toThrow(OnchurchSessionExpired);
    await expect(build({ userId: 7 }).useCase.execute('broken')).rejects.toThrow(OnchurchSessionExpired);
    expect(new OnchurchSessionExpired().getStatus()).toBe(401);
  });

  it('DB 장애는 401 로 바꾸지 않는다', async () => {
    await expect(build(new Error('db down')).useCase.execute(sign(86400))).rejects.toThrow('db down');
  });
});
