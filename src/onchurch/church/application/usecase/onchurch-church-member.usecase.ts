import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ONCHURCH_USER_REPOSITORY, IOnchurchUserRepository } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { OnchurchUser, ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { OnchurchUserNotFound } from '@/onchurch/user/domain/exception/onchurch-user.exception';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { OnchurchChurchManagementForbidden, OnchurchOwnerGradeImmutable } from '@/onchurch/church/domain/exception/onchurch-church.exception';
import {
  CHURCH_MASTER,
  isOnchurchPermission,
  ONCHURCH_PERMISSIONS,
  OnchurchMemberPermissionRepository,
  OnchurchPermission,
  sortPermissions,
} from '@/onchurch/church/application/service/onchurch-member-permission.repository';

@Injectable()
export class OnchurchListChurchMembersUseCase {
  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    private readonly managerResolver: OnchurchChurchManagerResolver,
  ) {}
  async execute(actingUserId: number): Promise<{ users: OnchurchUser[]; churchOwnerId: number | null; permissions: Map<number, OnchurchPermission[]> }> {
    const church = await this.managerResolver.resolveManagedChurch(actingUserId, 'saints');
    if (!church) return { users: [], churchOwnerId: null, permissions: new Map() };

    const owner = await this.userRepository.findOneOrThrowById(church.ownerId);
    const members = await this.userRepository.findMembersByChurchId(church.id);
    const users = [owner, ...members.filter(m => m.id !== church.ownerId)];
    // 회원마다 권한: 만든 사람은 전부, 관리자는 정해 둔 것(없으면 네 영역 전부), 일반 회원은 없음
    const permissions = new Map<number, OnchurchPermission[]>();
    for (const u of users) {
      if (u.id === church.ownerId) permissions.set(u.id, [...ONCHURCH_PERMISSIONS]);
      else if (u.role === ONCHURCH_USER_ROLE.ADMIN) permissions.set(u.id, await this.managerResolver.permissionsOf(church.id, u.id));
      else permissions.set(u.id, []);
    }
    // 오너를 맨 앞에 두고, 혹시 members 에 오너가 섞여 있으면 중복 제거.
    return { users, churchOwnerId: church.ownerId, permissions };
  }
}

@Injectable()
export class OnchurchRemoveChurchMemberUseCase {
  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    private readonly managerResolver: OnchurchChurchManagerResolver,
  ) {}
  async execute(actingUserId: number, memberId: number): Promise<void> {
    const church = await this.managerResolver.resolveManagedChurch(actingUserId, 'saints');
    if (!church) throw new OnchurchChurchManagementForbidden();
    if (memberId === church.ownerId) throw new OnchurchOwnerGradeImmutable();
    const member = await this.userRepository.findMemberByChurchId(church.id, memberId);
    if (!member) throw new OnchurchUserNotFound();
    // 마스터는 마스터만 내보낼 수 있다
    if (member.role === ONCHURCH_USER_ROLE.ADMIN && (await this.managerResolver.permissionsOf(church.id, memberId)).includes(CHURCH_MASTER)) {
      if (!(await this.managerResolver.resolveManagedChurch(actingUserId, CHURCH_MASTER))) throw new OnchurchChurchManagementForbidden();
    }
    await this.userRepository.softDeleteById(memberId);
  }
}

/** 회원의 권한(마스터·홈페이지·성도관리·재정 관리·주보 PPT)을 통째로 정한다. 마스터만. 하나라도 있으면 관리자 페이지에 들어온다. */
@Injectable()
export class OnchurchSetChurchMemberPermissionsUseCase {
  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    private readonly managerResolver: OnchurchChurchManagerResolver,
    private readonly permissions: OnchurchMemberPermissionRepository,
  ) {}
  async execute(actingUserId: number, targetId: number, raw: unknown): Promise<OnchurchPermission[]> {
    const church = await this.managerResolver.resolveMasterChurch(actingUserId);
    if (targetId === church.ownerId) throw new OnchurchOwnerGradeImmutable();
    if (!Array.isArray(raw) || !raw.every(isOnchurchPermission)) throw new BadRequestException('권한 목록이 올바르지 않아요.');
    const member = await this.userRepository.findMemberByChurchId(church.id, targetId);
    if (!member) throw new OnchurchUserNotFound();
    const perms = sortPermissions(raw);
    await this.permissions.save(church.id, targetId, perms);
    member.role = perms.length > 0 ? ONCHURCH_USER_ROLE.ADMIN : ONCHURCH_USER_ROLE.MEMBER;
    await this.userRepository.saveEntity(member);
    return perms;
  }
}

@Injectable()
export class OnchurchChangeChurchMemberRoleUseCase {
  constructor(private readonly setPermissions: OnchurchSetChurchMemberPermissionsUseCase) {}
  async execute(actingUserId: number, targetId: number, role: 'admin' | 'member'): Promise<void> {
    // 예전 화면용(관리자↔멤버). 이제 권한은 마스터가 정한다 — 관리자로 올리면 네 영역 전부, 내리면 없음.
    await this.setPermissions.execute(actingUserId, targetId, role === 'admin' ? ['site', 'saints', 'finance', 'ppt'] : []);
  }
}
