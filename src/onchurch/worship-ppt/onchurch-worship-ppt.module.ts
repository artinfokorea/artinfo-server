import { AwsS3Service } from '@/aws/s3/aws-s3.service';
import { OnchurchHymnController } from './onchurch-hymn.controller';
import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { OnchurchChurchModule } from '@/onchurch/church/onchurch-church.module';
import { OnchurchUserModule } from '@/onchurch/user/onchurch-user.module';
import { OnchurchAiUsageRepository } from '@/onchurch/worship-ppt/onchurch-ai-usage.repository';
import { OnchurchBibleController } from '@/onchurch/worship-ppt/onchurch-bible.controller';
import { OnchurchBibleRepository } from '@/onchurch/worship-ppt/onchurch-bible.repository';
import { OnchurchBibleUseCase } from '@/onchurch/worship-ppt/onchurch-bible.usecase';
import { OnchurchExtractWorshipOrderUseCase } from '@/onchurch/worship-ppt/onchurch-extract-worship-order.usecase';
import { OnchurchWorshipPptUsageController } from '@/onchurch/worship-ppt/onchurch-worship-ppt-usage.controller';
import { OnchurchWorshipPptUsageUseCase } from '@/onchurch/worship-ppt/onchurch-worship-ppt-usage.usecase';
import { OnchurchWorshipPptController } from '@/onchurch/worship-ppt/onchurch-worship-ppt.controller';
import { OnchurchWorshipPptJobProcessor } from '@/onchurch/worship-ppt/onchurch-worship-ppt-job.processor';
import { OnchurchWorshipPptJobRepository } from '@/onchurch/worship-ppt/onchurch-worship-ppt-job.repository';
import { ONCHURCH_WORSHIP_PPT_QUEUE, OnchurchWorshipPptJobUseCase } from '@/onchurch/worship-ppt/onchurch-worship-ppt-job.usecase';
import { WorshipOrderGptService } from '@/onchurch/worship-ppt/worship-order-gpt.service';

@Module({
  imports: [OnchurchChurchModule, OnchurchUserModule, BullModule.registerQueue({ name: ONCHURCH_WORSHIP_PPT_QUEUE })],
  controllers: [OnchurchHymnController, OnchurchWorshipPptController, OnchurchWorshipPptUsageController, OnchurchBibleController],
  providers: [
    AwsS3Service,
    OnchurchExtractWorshipOrderUseCase,
    OnchurchAiUsageRepository,
    WorshipOrderGptService,
    OnchurchBibleUseCase,
    OnchurchBibleRepository,
    OnchurchWorshipPptUsageUseCase,
    OnchurchWorshipPptJobRepository,
    OnchurchWorshipPptJobUseCase,
    OnchurchWorshipPptJobProcessor,
  ],
})
export class OnchurchWorshipPptModule {}
