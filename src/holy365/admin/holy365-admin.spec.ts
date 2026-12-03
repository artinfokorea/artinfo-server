import { Holy365AdminUseCase } from '@/holy365/admin/holy365-admin.controller';
import { Holy365UserRepository } from '@/holy365/user/infrastructure/holy365-user.repository';

function setup(roles: Record<number, string>) {
  const users = new Map(Object.entries(roles).map(([id, role]) => [Number(id), { id: Number(id), role }]));
  const revoked: number[] = [];
  const repository = {
    findById: async (id: number) => users.get(id) ?? null,
    findOneOrThrow: async (id: number) => {
      const user = users.get(id);
      if (!user) throw new Error('not found');
      return user;
    },
    update: async (id: number, patch: { role: string }) => void Object.assign(users.get(id)!, patch),
    revokeSessions: async (id: number) => void revoked.push(id),
    listForAdmin: async () => [...users.values()],
  } as unknown as Holy365UserRepository;

  return { useCase: new Holy365AdminUseCase(repository), users, revoked };
}

const codeOf = (promise: Promise<unknown>) => promise.then(() => null).catch(e => e.getResponse?.().code);

describe('Holy365AdminUseCase', () => {
  it('관리자는 승인 대기자를 승인한다', async () => {
    const { useCase, users } = setup({ 1: 'admin', 2: 'pending' });
    await useCase.changeRole(1, 2, 'user');
    expect(users.get(2)!.role).toBe('user');
  });

  it('승인을 해제하면 세션도 끊는다', async () => {
    const { useCase, users, revoked } = setup({ 1: 'admin', 2: 'user' });
    await useCase.changeRole(1, 2, 'pending');
    expect(users.get(2)!.role).toBe('pending');
    expect(revoked).toEqual([2]);
  });

  it('관리자가 아니면 막는다 (HOLY365-AUTH-014)', async () => {
    const { useCase, users } = setup({ 1: 'user', 2: 'pending' });
    expect(await codeOf(useCase.changeRole(1, 2, 'user'))).toBe('HOLY365-AUTH-014');
    expect(await codeOf(useCase.listUsers(1))).toBe('HOLY365-AUTH-014');
    expect(users.get(2)!.role).toBe('pending');
  });

  it('내 역할은 못 바꾼다 (HOLY365-AUTH-016)', async () => {
    const { useCase } = setup({ 1: 'admin' });
    expect(await codeOf(useCase.changeRole(1, 1, 'pending'))).toBe('HOLY365-AUTH-016');
  });

  it('모르는 역할은 거절 (HOLY365-AUTH-015)', async () => {
    const { useCase } = setup({ 1: 'admin', 2: 'pending' });
    expect(await codeOf(useCase.changeRole(1, 2, 'owner'))).toBe('HOLY365-AUTH-015');
  });
});
