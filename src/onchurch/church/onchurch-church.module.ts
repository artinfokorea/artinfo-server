import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OnchurchChurch } from '@/onchurch/church/domain/entity/onchurch-church.entity';
import { OnchurchPastor } from '@/onchurch/about/domain/entity/onchurch-pastor.entity';
import { OnchurchWorshipService } from '@/onchurch/worship/domain/entity/onchurch-worship-service.entity';
import { ONCHURCH_CHURCH_REPOSITORY } from '@/onchurch/church/domain/repository/onchurch-church.repository.interface';
import { OnchurchChurchRepository } from '@/onchurch/church/infrastructure/repository/onchurch-church.repository';
import { OnchurchChurchController } from '@/onchurch/church/presentation/controller/onchurch-church.controller';
import { OnchurchPublicChurchController } from '@/onchurch/church/presentation/controller/onchurch-public-church.controller';
import { OnchurchChurchMemberController } from '@/onchurch/church/presentation/controller/onchurch-church-member.controller';
import {
  OnchurchListChurchMembersUseCase,
  OnchurchRemoveChurchMemberUseCase,
  OnchurchChangeChurchMemberRoleUseCase,
  OnchurchSetChurchMemberPermissionsUseCase,
} from '@/onchurch/church/application/usecase/onchurch-church-member.usecase';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { OnchurchMemberPermissionRepository } from '@/onchurch/church/application/service/onchurch-member-permission.repository';
import { OnchurchScanMyChurchUseCase } from '@/onchurch/church/application/usecase/onchurch-scan-my-church.usecase';
import { OnchurchUpsertMyChurchUseCase } from '@/onchurch/church/application/usecase/onchurch-upsert-my-church.usecase';
import { OnchurchPublishMyChurchUseCase } from '@/onchurch/church/application/usecase/onchurch-publish-my-church.usecase';
import { OnchurchCheckSlugUseCase } from '@/onchurch/church/application/usecase/onchurch-check-slug.usecase';
import { OnchurchUpdateMySiteTemplateUseCase } from '@/onchurch/church/application/usecase/onchurch-update-my-site-template.usecase';
import { OnchurchUpdateMySiteDesignUseCase } from '@/onchurch/church/application/usecase/onchurch-update-my-site-design.usecase';
import { OnchurchApplyReferralCodeUseCase, OnchurchGetMyReferralUseCase } from '@/onchurch/church/application/usecase/onchurch-referral.usecase';
import { OnchurchGetPublicChurchUseCase } from '@/onchurch/church/application/usecase/onchurch-get-public-church.usecase';
import { OnchurchGetLiveStatusUseCase } from '@/onchurch/church/application/usecase/onchurch-get-live-status.usecase';
import { OnchurchListPublicChurchesUseCase } from '@/onchurch/church/application/usecase/onchurch-list-public-churches.usecase';
import { OnchurchSearchPublicChurchesUseCase } from '@/onchurch/church/application/usecase/onchurch-search-public-churches.usecase';
import { OnchurchListCustomDomainsUseCase } from '@/onchurch/church/application/usecase/onchurch-list-custom-domains.usecase';
import { OnchurchAutoUnpublishExpiredUseCase } from '@/onchurch/church/application/usecase/onchurch-auto-unpublish-expired.usecase';
import { OnchurchChurchRequiredService } from '@/onchurch/church/application/service/onchurch-church-required.service';
import { OnchurchSubscriptionScheduler } from '@/onchurch/church/scheduler/onchurch-subscription.scheduler';
import { OnchurchUserModule } from '@/onchurch/user/onchurch-user.module';
import { AwsSesService } from '@/aws/ses/aws-ses.service';
import { SchedulerLockModule } from '@/common/scheduler/scheduler-lock.module';

@Module({
  imports: [TypeOrmModule.forFeature([OnchurchChurch, OnchurchPastor, OnchurchWorshipService]), OnchurchUserModule, SchedulerLockModule],
  controllers: [OnchurchChurchController, OnchurchPublicChurchController, OnchurchChurchMemberController],
  providers: [
    { provide: ONCHURCH_CHURCH_REPOSITORY, useClass: OnchurchChurchRepository },
    OnchurchScanMyChurchUseCase,
    OnchurchUpsertMyChurchUseCase,
    OnchurchPublishMyChurchUseCase,
    OnchurchCheckSlugUseCase,
    OnchurchUpdateMySiteTemplateUseCase,
    OnchurchUpdateMySiteDesignUseCase,
    OnchurchGetMyReferralUseCase,
    OnchurchApplyReferralCodeUseCase,
    OnchurchGetPublicChurchUseCase,
    OnchurchGetLiveStatusUseCase,
    OnchurchListPublicChurchesUseCase,
    OnchurchListCustomDomainsUseCase,
    OnchurchSearchPublicChurchesUseCase,
    OnchurchAutoUnpublishExpiredUseCase,
    OnchurchChurchRequiredService,
    OnchurchSubscriptionScheduler,
    OnchurchListChurchMembersUseCase,
    OnchurchRemoveChurchMemberUseCase,
    OnchurchChangeChurchMemberRoleUseCase,
    OnchurchSetChurchMemberPermissionsUseCase,
    OnchurchChurchManagerResolver,
    OnchurchMemberPermissionRepository,
    AwsSesService,
  ],
  exports: [
    ONCHURCH_CHURCH_REPOSITORY,
    OnchurchChurchRequiredService,
    OnchurchChurchManagerResolver,
    OnchurchMemberPermissionRepository,
    OnchurchUpsertMyChurchUseCase,
    OnchurchPublishMyChurchUseCase,
    OnchurchApplyReferralCodeUseCase,
  ],
})
export class OnchurchChurchModule {}
