import { Module } from '@nestjs/common';
import { RedisRepository } from '@/common/redis/redis-repository.service';
import { SchedulerLockModule } from '@/common/scheduler/scheduler-lock.module';
import { OnchurchUserModule } from '@/onchurch/user/onchurch-user.module';
import { OnchurchLandingStatsController, OnchurchLandingTrackController } from '@/onchurch/landing-stats/onchurch-landing-stats.controller';
import { OnchurchLandingStatsRepository } from '@/onchurch/landing-stats/onchurch-landing-stats.repository';
import { OnchurchLandingStatsScheduler } from '@/onchurch/landing-stats/onchurch-landing-stats.scheduler';
import { OnchurchLandingStatsUseCase } from '@/onchurch/landing-stats/onchurch-landing-stats.usecase';
import { OnchurchSignupLinkUseCase } from '@/onchurch/landing-stats/onchurch-signup-link.usecase';
import { SystemModule } from '@/system/module/system.module';

/** 랜딩 전환 분석 — 익명 방문 기록(/onchurch/landing/track) + 마스터 조회(/onchurch/master/landing-stats) */
@Module({
  imports: [OnchurchUserModule, SchedulerLockModule, SystemModule],
  controllers: [OnchurchLandingTrackController, OnchurchLandingStatsController],
  providers: [OnchurchLandingStatsRepository, OnchurchLandingStatsUseCase, OnchurchLandingStatsScheduler, OnchurchSignupLinkUseCase, RedisRepository],
})
export class OnchurchLandingStatsModule {}
