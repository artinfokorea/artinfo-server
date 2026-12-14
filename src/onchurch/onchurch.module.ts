import { Module } from '@nestjs/common';
import { OnchurchAuthModule } from '@/onchurch/auth/onchurch-auth.module';
import { OnchurchUserModule } from '@/onchurch/user/onchurch-user.module';
import { OnchurchChurchModule } from '@/onchurch/church/onchurch-church.module';
import { OnchurchBannerModule } from '@/onchurch/banner/onchurch-banner.module';
import { OnchurchNoticeModule } from '@/onchurch/notice/onchurch-notice.module';
import { OnchurchCustomPageModule } from '@/onchurch/custom-page/onchurch-custom-page.module';
import { OnchurchEventModule } from '@/onchurch/event/onchurch-event.module';
import { OnchurchAboutModule } from '@/onchurch/about/onchurch-about.module';
import { OnchurchTransportationModule } from '@/onchurch/transportation/onchurch-transportation.module';
import { OnchurchWorshipModule } from '@/onchurch/worship/onchurch-worship.module';
import { OnchurchSermonModule } from '@/onchurch/sermon/onchurch-sermon.module';
import { OnchurchGalleryModule } from '@/onchurch/gallery/onchurch-gallery.module';
import { OnchurchInquiryModule } from '@/onchurch/inquiry/onchurch-inquiry.module';
import { OnchurchBulletinModule } from '@/onchurch/bulletin/onchurch-bulletin.module';
import { OnchurchCommunityModule } from '@/onchurch/community/onchurch-community.module';
import { OnchurchSaintModule } from '@/onchurch/saint/onchurch-saint.module';
import { OnchurchVisitationModule } from '@/onchurch/visitation/onchurch-visitation.module';
import { OnchurchFinanceModule } from '@/onchurch/finance/onchurch-finance.module';
import { OnchurchAttendanceModule } from '@/onchurch/attendance/onchurch-attendance.module';
import { OnchurchMasterModule } from '@/onchurch/master/onchurch-master.module';
import { OnchurchCommunityBlockModule } from '@/onchurch/community-block/onchurch-community-block.module';
import { OnchurchAppVersionModule } from '@/onchurch/app-version/onchurch-app-version.module';
import { OnchurchPushModule } from '@/onchurch/push/onchurch-push.module';
import { OnchurchImportModule } from '@/onchurch/importer/onchurch-import.module';
import { OnchurchSiteImportModule } from '@/onchurch/site-import/onchurch-site-import.module';
import { OnchurchSalesLeadModule } from '@/onchurch/sales/onchurch-sales-lead.module';
import { OnchurchWorshipPptModule } from '@/onchurch/worship-ppt/onchurch-worship-ppt.module';
import { OnchurchLandingStatsModule } from '@/onchurch/landing-stats/onchurch-landing-stats.module';
import { OnchurchChurchExportModule } from '@/onchurch/export/onchurch-church-export.module';

@Module({
  imports: [
    OnchurchAuthModule,
    OnchurchUserModule,
    OnchurchChurchModule,
    OnchurchBannerModule,
    OnchurchNoticeModule,
    OnchurchCustomPageModule,
    OnchurchEventModule,
    OnchurchAboutModule,
    OnchurchTransportationModule,
    OnchurchWorshipModule,
    OnchurchSermonModule,
    OnchurchGalleryModule,
    OnchurchInquiryModule,
    OnchurchBulletinModule,
    OnchurchCommunityModule,
    OnchurchSaintModule,
    OnchurchVisitationModule,
    OnchurchFinanceModule,
    OnchurchAttendanceModule,
    OnchurchMasterModule,
    OnchurchAppVersionModule,
    OnchurchCommunityBlockModule,
    OnchurchPushModule,
    OnchurchImportModule,
    OnchurchSiteImportModule,
    OnchurchSalesLeadModule,
    OnchurchWorshipPptModule,
    OnchurchLandingStatsModule,
    OnchurchChurchExportModule,
  ],
})
export class OnchurchModule {}
