import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SCHEDULER_LOCK_TTL_MS, SchedulerLockService } from '@/common/scheduler/scheduler-lock.service';
import { PerformanceViewsRepository } from '@/performance/views/performance-views.repository';
import { pendingRollupRange, yesterdayInKst } from '@/performance/views/performance-views.policy';

/**
 * 매시간 10분, 밀린 날짜의 공연 일별 조회수를 집계해 저장한다. 배포 후 첫 실행이 방문 기록 첫날부터 채우고,
 * 그다음부터는 마지막 이틀만 다시 센다 (집계는 멱등이라 두 인스턴스가 겹쳐 돌아도 결과는 같다)
 */
@Injectable()
export class PerformanceViewsScheduler {
  private readonly logger = new Logger(PerformanceViewsScheduler.name);

  constructor(
    private readonly repository: PerformanceViewsRepository,
    private readonly schedulerLock: SchedulerLockService,
  ) {}

  @Cron('0 10 * * * *', { name: 'performanceViewsRollup', timeZone: 'Asia/Seoul' })
  async handleHourlyRollup(): Promise<void> {
    await this.schedulerLock.runExclusive('performanceViewsRollup', SCHEDULER_LOCK_TTL_MS.HOURLY, () => this.rollupPending());
  }

  private async rollupPending(): Promise<void> {
    try {
      const { lastRolledUp, firstActivity } = await this.repository.bounds();
      const range = pendingRollupRange(lastRolledUp, firstActivity, yesterdayInKst());
      if (!range) return;
      await this.repository.rollup(range.from, range.to);
      this.logger.log(`공연 일별 조회수 집계: ${range.from} ~ ${range.to}`);
    } catch (error) {
      this.logger.error(`공연 일별 조회수 집계 실패: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
