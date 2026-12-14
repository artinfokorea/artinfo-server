import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { OnchurchAiUsageRepository, WorshipPptUsageRow } from '@/onchurch/worship-ppt/onchurch-ai-usage.repository';
import { OnchurchWorshipPptJobRepository, WorshipPptFailureRow } from '@/onchurch/worship-ppt/onchurch-worship-ppt-job.repository';

const RECENT_FAILURES = 20;

/** 예배 PPT 사용 현황. PPT 는 브라우저에서 만들어지므로 만든 횟수만 따로 받아 기록한다(내용은 받지 않는다). */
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
    const [items, failures] = await Promise.all([this.usage.summarizeWorshipPpt(), this.jobs.listRecentFailed(RECENT_FAILURES)]);
    return { items, failures };
  }
}
