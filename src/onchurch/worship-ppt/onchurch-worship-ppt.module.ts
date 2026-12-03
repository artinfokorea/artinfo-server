import { AwsS3Service } from '@/aws/s3/aws-s3.service';
import { OnchurchHymnController } from './onchurch-hymn.controller';
import { Module } from '@nestjs/common';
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
import { WorshipOrderGptService } from '@/onchurch/worship-ppt/worship-order-gpt.service';

@Module({
  imports: [OnchurchChurchModule, OnchurchUserModule],
  controllers: [OnchurchHymnController, OnchurchWorshipPptController, OnchurchWorshipPptUsageController, OnchurchBibleController],
  providers: [
    AwsS3Service,
    OnchurchExtractWorshipOrderUseCase,
    OnchurchAiUsageRepository,
    WorshipOrderGptService,
    OnchurchBibleUseCase,
    OnchurchBibleRepository,
    OnchurchWorshipPptUsageUseCase,
  ],
})
export class OnchurchWorshipPptModule {}
