import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { OnchurchAiUsageRepository } from '@/onchurch/worship-ppt/onchurch-ai-usage.repository';
import { OnchurchWorshipPptJobRepository, WorshipPptFailureRow, WorshipPptUsageRow } from '@/onchurch/worship-ppt/onchurch-worship-ppt-job.repository';

const RECENT_FAILURES = 20;

/** 예배 PPT 사용 현황. 마스터 현황은 주보 → PPT 작업 기준으로 센다. */
@Injectable()
export class OnchurchWorshipPptUsageUseCase {
  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    private readonly managerResolver: OnchurchChurchManagerResolver,
    private readonly usage: OnchurchAiUsageRepository,
    private readonly jobs: OnchurchWorshipPptJobRepository,
  ) {}

  async recordCreated(userId: number): Promise<void> {
    const church = await this.managerResolver.resolveManagedChurch(userId, 'ppt');
    if (!church) throw new ForbiddenException('교회 관리자만 사용할 수 있습니다.');
    await this.usage.record(church.id, userId, 'worship-ppt');
  }

  async summarize(userId: number): Promise<{ items: WorshipPptUsageRow[]; failures: WorshipPptFailureRow[] }> {
    const user = await this.userRepository.findOneOrThrowById(userId);
    if (user.role !== ONCHURCH_USER_ROLE.MASTER) throw new ForbiddenException('마스터 권한이 필요합니다.');
    const [items, failures] = await Promise.all([this.jobs.summarize(), this.jobs.listRecentFailed(RECENT_FAILURES)]);
    return { items, failures };
  }
}
