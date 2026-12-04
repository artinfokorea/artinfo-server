import { Holy365AuthUseCase } from '@/holy365/auth/application/holy365-auth.usecase';
import { Holy365UserRepository } from '@/holy365/user/infrastructure/holy365-user.repository';
import { Holy365TokenService } from '@/holy365/auth/infrastructure/holy365-token.service';
import { canSignIn } from '@/holy365/user/domain/service/holy365-role';
import { Holy365Errors } from '@/holy365/common/holy365.exception';

// 테스트 전용 비밀번호의 해시 (운영 계정과 무관)
const TEST_PASSWORD = 'test-only-pw';
const TEST_HASH = '$2b$04$mNycRG.12CrvRXD51yQuIO6x.Y8nXwQHnsJmPvwsIS0gxE5ON8OPy';

function setup(role = 'admin') {
  const user = { id: 1, name: 'holy365', email: null, role, loginId: 'holy365', passwordHash: TEST_HASH };
  const userRepository = {
    findByLoginIdWithPassword: async (loginId: string) => (loginId === 'holy365' ? { ...user } : null),
    update: async () => undefined,
  } as unknown as Holy365UserRepository;
  const tokenService = {
    issue: async (u: { role: string }) => {
      if (!canSignIn(u.role)) throw Holy365Errors.pendingApproval();
      return { accessToken: 'a', refreshToken: 'r' };
    },
  } as unknown as Holy365TokenService;

  return new Holy365AuthUseCase(userRepository, tokenService, null as never, null as never, null as never);
}

const codeOf = (promise: Promise<unknown>) => promise.then(() => null).catch(e => e.getResponse?.().code);

describe('Holy365AuthUseCase.passwordLogin', () => {
  it('아이디 · 비밀번호가 맞으면 로그인된다 (대소문자 · 공백 무시), 응답에 해시가 없다', async () => {
    const result = await setup().passwordLogin({ loginId: ' Holy365 ', password: TEST_PASSWORD });
    expect(result.user.name).toBe('holy365');
    expect((result.user as { passwordHash?: string }).passwordHash).toBeUndefined();
    expect(result.auth.accessToken).toBe('a');
  });

  it('비밀번호가 틀리거나 없는 아이디면 HOLY365-AUTH-017', async () => {
    const useCase = setup();
    expect(await codeOf(useCase.passwordLogin({ loginId: 'holy365', password: 'wrong' }))).toBe('HOLY365-AUTH-017');
    expect(await codeOf(useCase.passwordLogin({ loginId: 'nobody', password: TEST_PASSWORD }))).toBe('HOLY365-AUTH-017');
  });

  it('5번 틀리면 맞는 비밀번호도 15분 동안 HOLY365-AUTH-018', async () => {
    const useCase = setup();
    for (let i = 0; i < 5; i++) await codeOf(useCase.passwordLogin({ loginId: 'holy365', password: 'wrong' }, 0));
    expect(await codeOf(useCase.passwordLogin({ loginId: 'holy365', password: TEST_PASSWORD }, 60_000))).toBe('HOLY365-AUTH-018');
    expect(await codeOf(useCase.passwordLogin({ loginId: 'holy365', password: TEST_PASSWORD }, 15 * 60_000))).toBeNull();
  });

  it('승인 대기 계정은 비밀번호가 맞아도 HOLY365-AUTH-013', async () => {
    expect(await codeOf(setup('pending').passwordLogin({ loginId: 'holy365', password: TEST_PASSWORD }))).toBe('HOLY365-AUTH-013');
  });
});
