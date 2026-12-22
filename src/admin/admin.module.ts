import { Module } from '@nestjs/common';
import { AdminStatsController } from '@/admin/admin-stats.controller';
import { AdminStatsService } from '@/admin/admin-stats.service';
import { AdminStatsRepository } from '@/admin/repository/admin-stats.repository';
import { ArtinfoAdminGuard } from '@/admin/guard/artinfo-admin.guard';
import { AdminUsersController } from '@/admin/admin-users.controller';
import { AdminUsersService } from '@/admin/admin-users.service';
import { AdminUsersRepository } from '@/admin/repository/admin-users.repository';
import { AdminAppVersionController } from '@/admin/admin-app-version.controller';
import { AdminInquiriesController } from '@/admin/admin-inquiries.controller';
import { AdminInquiriesService } from '@/admin/admin-inquiries.service';
import { AdminInquiriesRepository } from '@/admin/repository/admin-inquiries.repository';
import { AdminCompetitionsController } from '@/admin/admin-competitions.controller';
import { CompetitionModule } from '@/competition/competition.module';
import { AppVersionModule } from '@/app-version/app-version.module';

/** 아트인포 관리자 — 지표 대시보드(/admin/stats/*)·회원 관리(/admin/users/*)·앱 최소 버전(/admin/app-versions)·문의(/admin/inquiries)·콩쿠르 검토(/admin/competitions/reviews). ADMIN 만 접근 */
@Module({
  imports: [AppVersionModule, CompetitionModule],
  controllers: [AdminStatsController, AdminUsersController, AdminAppVersionController, AdminInquiriesController, AdminCompetitionsController],
  providers: [
    AdminStatsService,
    AdminStatsRepository,
    AdminUsersService,
    AdminUsersRepository,
    AdminInquiriesService,
    AdminInquiriesRepository,
    ArtinfoAdminGuard,
  ],
})
export class AdminModule {}
