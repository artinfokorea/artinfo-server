import { Inject, Injectable } from '@nestjs/common';
import { ONCHURCH_CHURCH_REPOSITORY, IOnchurchChurchRepository } from '@/onchurch/church/domain/repository/onchurch-church.repository.interface';
import { ONCHURCH_USER_REPOSITORY, IOnchurchUserRepository } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { OnchurchChurch } from '@/onchurch/church/domain/entity/onchurch-church.entity';
import { ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { OnchurchChurchManagementForbidden } from '@/onchurch/church/domain/exception/onchurch-church.exception';
import {
  areasFrom,
  CHURCH_MASTER,
  ONCHURCH_PERMISSIONS,
  OnchurchArea,
  OnchurchMemberPermissionRepository,
  OnchurchPermission,
} from '@/onchurch/church/application/service/onchurch-member-permission.repository';

export type OnchurchChurchRole = 'owner' | 'admin' | 'member';

/**
 * 한 사용자가 "소유" 또는 "관리자"로서 관리할 수 있는 교회를 해석한다.
 * - 오너: onchurch_churches.owner_id == userId
 * - 관리자: user.churchId 가 있고 user.role === 'admin'
 * 기존 관리 usecase 들이 findByOwnerId(signature.id) 로 자기 소유 교회만 찾던 것을
 * 이 리졸버로 대체해 비소유자 관리자도 같은 교회를 관리하게 한다.
 */
@Injectable()
export class OnchurchChurchManagerResolver {
  constructor(
    @Inject(ONCHURCH_CHURCH_REPOSITORY) private readonly churchRepository: IOnchurchChurchRepository,
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    private readonly permissions: OnchurchMemberPermissionRepository,
  ) {}

  /**
   * 관리 가능한 교회. 없으면 null (호출부가 404/[] 등 결정).
   * area 를 주면 그 영역을 맡은 사람만 — 교회 대표는 늘, 다른 회원은 대표가 그 영역을 맡겼을 때만.
   * area 없이 부르면 영역이 하나라도 있는 사람(관리자 페이지 진입·공통 정보).
   */
  async resolveManagedChurch(userId: number, area?: OnchurchArea | typeof CHURCH_MASTER): Promise<OnchurchChurch | null> {
    const owned = await this.churchRepository.findByOwnerId(userId);
    if (owned) return owned;

    const user = await this.userRepository.findOneOrThrowById(userId);
    if (!user.churchId || user.role !== ONCHURCH_USER_ROLE.ADMIN) return null;
    if (area) {
      const perms = await this.permissionsOf(user.churchId, userId);
      const ok = area === CHURCH_MASTER ? perms.includes(CHURCH_MASTER) : areasFrom(perms).includes(area);
      if (!ok) return null;
    }
    return this.churchRepository.findById(user.churchId);
  }

  /** 마스터만(교회를 만든 사람 포함). 아니면 403 */
  async resolveMasterChurch(userId: number): Promise<OnchurchChurch> {
    const church = await this.resolveManagedChurch(userId, CHURCH_MASTER);
    if (!church) throw new OnchurchChurchManagementForbidden();
    return church;
  }

  /** 내 권한. 교회를 만든 사람은 전부, 교회와 무관하면 빈 배열 */
  async resolvePermissions(userId: number): Promise<OnchurchPermission[]> {
    const owned = await this.churchRepository.findByOwnerId(userId);
    if (owned) return [...ONCHURCH_PERMISSIONS];
    const user = await this.userRepository.findOneOrThrowById(userId);
    if (!user.churchId || user.role !== ONCHURCH_USER_ROLE.ADMIN) return [];
    return this.permissionsOf(user.churchId, userId);
  }

  /** 관리자(role=admin)의 권한 — 정해 둔 적 없으면 이 기능 전부터 관리자였던 사람이라 마스터(2026-12-13 사용자 결정) */
  async permissionsOf(churchId: number, userId: number): Promise<OnchurchPermission[]> {
    return (await this.permissions.find(churchId, userId)) ?? [...ONCHURCH_PERMISSIONS];
  }

  /** owner-key 작업(upsert/publish 등)을 위한 실제 owner_id. 관리 권한 없으면 403. */
  async resolveOwnerId(userId: number, area?: OnchurchArea): Promise<number> {
    const church = await this.resolveManagedChurch(userId, area);
    if (!church) throw new OnchurchChurchManagementForbidden();
    return church.ownerId;
  }

  /** 프론트 게이팅용 등급. 교회와 무관하면 null. */
  async resolveChurchRole(userId: number): Promise<OnchurchChurchRole | null> {
    const owned = await this.churchRepository.findByOwnerId(userId);
    if (owned) return 'owner';

    const user = await this.userRepository.findOneOrThrowById(userId);
    if (!user.churchId) return null;
    return user.role === ONCHURCH_USER_ROLE.ADMIN ? 'admin' : 'member';
  }
}
