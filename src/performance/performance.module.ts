import { Module } from '@nestjs/common';
import { PerformanceController } from '@/performance/performance.controller';
import { PerformanceService } from '@/performance/performance.service';
import { PerformanceRepository } from '@/performance/repository/performance.repository';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Performance } from '@/performance/performance.entity';
import { PerformanceArea } from '@/performance/performance-area.entity';
import { PerformanceAreaRepository } from '@/performance/repository/performance-area.repository';
import { UserRepository } from '@/user/repository/user.repository';
import { User } from '@/user/entity/user.entity';
import { PerformanceAreaService } from '@/performance/performance-area.service';
import { SchedulerLockModule } from '@/common/scheduler/scheduler-lock.module';
import { PerformanceViewsRepository } from '@/performance/views/performance-views.repository';
import { PerformanceViewsScheduler } from '@/performance/views/performance-views.scheduler';

@Module({
  imports: [TypeOrmModule.forFeature([Performance, PerformanceArea, User]), SchedulerLockModule],
  controllers: [PerformanceController],
  providers: [
    PerformanceService,
    PerformanceAreaService,
    PerformanceRepository,
    PerformanceAreaRepository,
    UserRepository,
    PerformanceViewsRepository,
    PerformanceViewsScheduler,
  ],
})
export class PerformanceModule {}
