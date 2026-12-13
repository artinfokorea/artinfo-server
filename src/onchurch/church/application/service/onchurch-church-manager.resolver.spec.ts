import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { OnchurchSetChurchMemberPermissionsUseCase } from '@/onchurch/church/application/usecase/onchurch-church-member.usecase';
import { OnchurchPermission } from '@/onchurch/church/application/service/onchurch-member-permission.repository';
import { ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';

// 교회 7: 만든 사람 1. 회원 2(기존 관리자, 권한 줄 없음), 3(PPT 만 맡음), 4(일반 회원), 5(마스터를 받은 사람)
function setup() {
  const church = { id: 7, ownerId: 1 };
  const users: Record<number, { id: number; churchId: number | null; role: ONCHURCH_USER_ROLE }> = {
    1: { id: 1, churchId: 7, role: ONCHURCH_USER_ROLE.ADMIN },
    2: { id: 2, churchId: 7, role: ONCHURCH_USER_ROLE.ADMIN },
    3: { id: 3, churchId: 7, role: ONCHURCH_USER_ROLE.ADMIN },
    4: { id: 4, churchId: 7, role: ONCHURCH_USER_ROLE.MEMBER },
    5: { id: 5, churchId: 7, role: ONCHURCH_USER_ROLE.ADMIN },
  };
  const saved = new Map<number, OnchurchPermission[]>([
    [3, ['ppt']],
    [5, ['master']],
  ]);
  const churchRepo = { findByOwnerId: jest.fn(async (id: number) => (id === 1 ? church : null)), findById: jest.fn(async () => church) };
  const userRepo = {
    findOneOrThrowById: jest.fn(async (id: number) => users[id]),
    findMemberByChurchId: jest.fn(async (_c: number, id: number) => users[id]),
    saveEntity: jest.fn(async (u: unknown) => u),
  };
  const permRepo = {
    find: jest.fn(async (_c: number, id: number) => saved.get(id) ?? null),
    save: jest.fn(async (_c: number, id: number, p: OnchurchPermission[]) => void saved.set(id, p)),
  };
  const resolver = new OnchurchChurchManagerResolver(churchRepo as never, userRepo as never, permRepo as never);
  const setPerms = new OnchurchSetChurchMemberPermissionsUseCase(userRepo as never, resolver, permRepo as never);
  return { resolver, setPerms, users, saved };
}

describe('교회 권한(마스터·영역)', () => {
  it('만든 사람과 기존 관리자는 마스터, 영역만 받은 사람은 그 영역만', async () => {
    const { resolver } = setup();
    expect(await resolver.resolvePermissions(1)).toEqual(['master', 'site', 'saints', 'finance', 'ppt']);
    expect(await resolver.resolvePermissions(2)).toEqual(['master', 'site', 'saints', 'finance', 'ppt']);
    expect(await resolver.resolvePermissions(3)).toEqual(['ppt']);
    expect(await resolver.resolvePermissions(4)).toEqual([]);
    expect(await resolver.resolveManagedChurch(3, 'ppt')).not.toBeNull();
    expect(await resolver.resolveManagedChurch(3, 'saints')).toBeNull();
    expect(await resolver.resolveManagedChurch(3, 'master')).toBeNull();
    expect(await resolver.resolveManagedChurch(5, 'finance')).not.toBeNull(); // 마스터는 모든 영역
    expect(await resolver.resolveManagedChurch(4)).toBeNull();
  });

  it('권한은 마스터만 정하고, 받은 마스터도 만든 사람은 못 바꾼다. 권한이 생기면 관리자 페이지에 들어온다', async () => {
    const { setPerms, users, saved } = setup();
    await expect(setPerms.execute(3, 4, ['site'])).rejects.toThrow(); // 영역만 맡은 사람은 못 정한다
    await expect(setPerms.execute(5, 1, [])).rejects.toThrow(); // 받은 마스터가 만든 사람을 건드리지 못한다
    await expect(setPerms.execute(5, 4, ['owner'])).rejects.toThrow();
    expect(await setPerms.execute(5, 4, ['ppt', 'site'])).toEqual(['site', 'ppt']);
    expect(users[4].role).toBe(ONCHURCH_USER_ROLE.ADMIN);
    expect(await setPerms.execute(1, 3, [])).toEqual([]);
    expect(users[3].role).toBe(ONCHURCH_USER_ROLE.MEMBER);
    expect(saved.get(3)).toEqual([]);
  });
});
