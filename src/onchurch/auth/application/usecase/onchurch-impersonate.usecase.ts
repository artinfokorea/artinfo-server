import { ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { IOnchurchAuthRepository, ONCHURCH_AUTH_REPOSITORY } from '@/onchurch/auth/domain/repository/onchurch-auth.repository.interface';
import { IOnchurchChurchRepository, ONCHURCH_CHURCH_REPOSITORY } from '@/onchurch/church/domain/repository/onchurch-church.repository.interface';
import { OnchurchAuth } from '@/onchurch/auth/domain/entity/onchurch-auth.entity';
import { ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';

/**
 * 마스터가 고른 교회의 관리자 페이지에 들어간다.
 * 관리 API 가 모두 로그인 계정으로 교회를 찾으므로, 그 교회 대표(owner) 계정의 세션을 새로 만들어 준다.
 * 세션에 들어간 마스터를 남겨, 대표의 마지막 접속 집계에서 빼고 나중에 누가 들어갔는지 볼 수 있게 한다.
 */
@Injectable()
export class OnchurchImpersonateUseCase {
  private readonly logger = new Logger(OnchurchImpersonateUseCase.name);

  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    @Inject(ONCHURCH_AUTH_REPOSITORY) private readonly authRepository: IOnchurchAuthRepository,
    @Inject(ONCHURCH_CHURCH_REPOSITORY) private readonly churchRepository: IOnchurchChurchRepository,
  ) {}

  async execute(masterUserId: number, churchId: number): Promise<OnchurchAuth> {
    const master = await this.userRepository.findOneOrThrowById(masterUserId);
    if (master.role !== ONCHURCH_USER_ROLE.MASTER) throw new ForbiddenException('마스터 권한이 필요합니다.');

    const church = await this.churchRepository.findById(churchId);
    if (!church) throw new NotFoundException('교회를 찾을 수 없습니다.');

    const owner = await this.userRepository.findOneOrThrowById(church.ownerId);
    this.logger.log(`master ${master.id} → church ${church.id} (owner ${owner.id})`);
    return this.authRepository.create({ userId: owner.id, impersonatedBy: master.id }, owner);
  }
}
