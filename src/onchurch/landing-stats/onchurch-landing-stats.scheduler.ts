import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SCHEDULER_LOCK_TTL_MS, SchedulerLockService } from '@/common/scheduler/scheduler-lock.service';
import { OnchurchLandingStatsRepository } from '@/onchurch/landing-stats/onchurch-landing-stats.repository';

@Injectable()
export class OnchurchLandingStatsScheduler {
  constructor(
    private readonly repository: OnchurchLandingStatsRepository,
    private readonly schedulerLock: SchedulerLockService,
  ) {}

  // 매일 새벽 4시 30분(KST) — 보관 기간(180일)이 지난 방문 기록 삭제
  @Cron('0 30 4 * * *', { name: 'onchurchLandingStatsCleanup', timeZone: 'Asia/Seoul' })
  async cleanup(): Promise<void> {
    await this.schedulerLock.runExclusive('onchurchLandingStatsCleanup', SCHEDULER_LOCK_TTL_MS.DAILY, () => this.repository.deleteExpired());
  }
}
