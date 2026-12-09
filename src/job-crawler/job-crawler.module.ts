import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AwsS3Service } from '@/aws/s3/aws-s3.service';
import { DocumentConverterModule } from '@/document-converter/document-converter.module';
import { Job } from '@/job/entity/job.entity';
import { MajorCategory } from '@/job/entity/major-category.entity';
import { JobModule } from '@/job/module/job.module';
import { User } from '@/user/entity/user.entity';
import { UserRepository } from '@/user/repository/user.repository';
import { BoryeongChoirJobCrawler } from './boryeong/boryeong-choir-job.crawler';
import { BoryeongNoticeClient } from './boryeong/boryeong-notice.client';
import { BucheonChoirJobCrawler } from './bucheon/bucheon-choir-job.crawler';
import { BucheonNoticeClient } from './bucheon/bucheon-notice.client';
import { ChuncheonNoticeClient } from './chuncheon/chuncheon-notice.client';
import { ChuncheonPhilharmonicJobCrawler } from './chuncheon/chuncheon-philharmonic-job.crawler';
import { SejongNoticeClient } from './sejong/sejong-notice.client';
import { SejongArtsJobCrawler } from './sejong/sejong-arts-job.crawler';
import { GimcheonArtJobCrawler } from './gimcheon/gimcheon-art-job.crawler';
import { GimcheonNoticeClient } from './gimcheon/gimcheon-notice.client';
import { GongjuNoticeClient } from './gongju/gongju-notice.client';
import { GongjuPhilharmonicJobCrawler } from './gongju/gongju-philharmonic-job.crawler';
import { JobCrawlerController } from './controller/job-crawler.controller';
import { IncheonNoticeClient } from './incheon/incheon-notice.client';
import { IncheonPhilharmonicJobCrawler } from './incheon/incheon-philharmonic-job.crawler';
import { JobCrawlerService } from './job-crawler.service';
import { NationalChorusJobCrawler } from './nationalchorus/nationalchorus-job.crawler';
import { NationalChorusNoticeClient } from './nationalchorus/nationalchorus-notice.client';
import { MokpoArtJobCrawler } from './mokpo/mokpo-art-job.crawler';
import { MokpoNoticeClient } from './mokpo/mokpo-notice.client';
import { SeosanChoirJobCrawler } from './seosan/seosan-choir-job.crawler';
import { SeosanNoticeClient } from './seosan/seosan-notice.client';
import { JobCrawlerScheduler } from './scheduler/job-crawler.scheduler';
import { JOB_SOURCE_CRAWLERS, JobSourceCrawler } from './source/job-source';
import { JobSourceSupport } from './source/job-source.support';
import { UijeongbuChoirJobCrawler } from './uijeongbu/uijeongbu-choir-job.crawler';
import { UijeongbuNoticeClient } from './uijeongbu/uijeongbu-notice.client';
import { UlsanNoticeClient } from './ulsan/ulsan-notice.client';
import { UlsanPhilharmonicJobCrawler } from './ulsan/ulsan-philharmonic-job.crawler';
import { SchedulerLockModule } from '@/common/scheduler/scheduler-lock.module';

/**
 * 외부 사이트의 채용 공고를 수집해 채용으로 등록한다. 매일 23:00 KST 스케줄 + 관리자 수동 실행 API.
 * 새 기관을 붙이려면: JobSourceCrawler 구현 → providers 에 추가 → 아래 JOB_SOURCE_CRAWLERS 목록에 넣는다.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Job, MajorCategory, User]), JobModule, DocumentConverterModule, SchedulerLockModule],
  controllers: [JobCrawlerController],
  providers: [
    JobCrawlerService,
    JobCrawlerScheduler,
    JobSourceSupport,
    AwsS3Service,
    UserRepository,
    MokpoNoticeClient,
    MokpoArtJobCrawler,
    UlsanNoticeClient,
    UlsanPhilharmonicJobCrawler,
    BoryeongNoticeClient,
    BoryeongChoirJobCrawler,
    SeosanNoticeClient,
    SeosanChoirJobCrawler,
    BucheonNoticeClient,
    BucheonChoirJobCrawler,
    IncheonNoticeClient,
    IncheonPhilharmonicJobCrawler,
    GimcheonNoticeClient,
    GimcheonArtJobCrawler,
    ChuncheonNoticeClient,
    ChuncheonPhilharmonicJobCrawler,
    SejongNoticeClient,
    SejongArtsJobCrawler,
    GongjuNoticeClient,
    GongjuPhilharmonicJobCrawler,
    UijeongbuNoticeClient,
    UijeongbuChoirJobCrawler,
    NationalChorusNoticeClient,
    NationalChorusJobCrawler,
    {
      provide: JOB_SOURCE_CRAWLERS,
      useFactory: (...sources: JobSourceCrawler[]) => sources,
      inject: [
        MokpoArtJobCrawler,
        UlsanPhilharmonicJobCrawler,
        BoryeongChoirJobCrawler,
        SeosanChoirJobCrawler,
        BucheonChoirJobCrawler,
        IncheonPhilharmonicJobCrawler,
        GimcheonArtJobCrawler,
        ChuncheonPhilharmonicJobCrawler,
        SejongArtsJobCrawler,
        GongjuPhilharmonicJobCrawler,
        UijeongbuChoirJobCrawler,
        NationalChorusJobCrawler,
      ],
    },
  ],
})
export class JobCrawlerModule {}
