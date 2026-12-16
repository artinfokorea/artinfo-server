import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { OnchurchImpersonateUseCase } from '@/onchurch/auth/application/usecase/onchurch-impersonate.usecase';

/**
 * 마스터가 고른 교회의 관리자 페이지에 그 교회 대표 계정으로 들어간다
 * 사용자: 1 = 마스터, 2 = 교회 10 대표(owner), 3 = 다른 교회 관리자
 * 기대:
 * - 마스터만 쓸 수 있다(그 외 403)
 * - 교회 대표 계정의 새 로그인 세션을 만들고, 그 세션에 들어간 마스터(1)를 기록한다
 * - 없는 교회면 404
 */
function build() {
  const users: Record<number, any> = {
    1: { id: 1, role: 'master' },
    2: { id: 2, role: 'owner' },
    3: { id: 3, role: 'admin' },
  };
  const created: any[] = [];
  const useCase = new OnchurchImpersonateUseCase(
    { findOneOrThrowById: async (id: number) => users[id] } as any,
    {
      create: async (creator: any, user: any) => {
        created.push({ creator, userId: user.id });
        return { accessToken: 'at', refreshToken: 'rt' };
      },
    } as any,
    { findById: async (id: number) => (id === 10 ? { id: 10, ownerId: 2 } : null) } as any,
  );
  return { useCase, created };
}

describe('OnchurchImpersonateUseCase', () => {
  it('마스터는 교회 대표 계정으로 새 세션을 받고, 세션에 마스터가 기록된다', async () => {
    const t = build();
    const auth = await t.useCase.execute(1, 10);
    expect(auth).toEqual({ accessToken: 'at', refreshToken: 'rt' });
    expect(t.created).toEqual([{ creator: { userId: 2, impersonatedBy: 1 }, userId: 2 }]);
  });

  it('마스터가 아니면 403, 세션을 만들지 않는다', async () => {
    const t = build();
    await expect(t.useCase.execute(3, 10)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(t.useCase.execute(2, 10)).rejects.toBeInstanceOf(ForbiddenException);
    expect(t.created).toEqual([]);
  });

  it('없는 교회면 404', async () => {
    const t = build();
    await expect(t.useCase.execute(1, 99)).rejects.toBeInstanceOf(NotFoundException);
    expect(t.created).toEqual([]);
  });
});
