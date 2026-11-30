import { Module } from '@nestjs/common';
import { OnchurchChurchModule } from '@/onchurch/church/onchurch-church.module';
import { OnchurchUserModule } from '@/onchurch/user/onchurch-user.module';
import { OnchurchAiUsageRepository } from '@/onchurch/worship-ppt/onchurch-ai-usage.repository';
import { OnchurchExtractWorshipOrderUseCase } from '@/onchurch/worship-ppt/onchurch-extract-worship-order.usecase';
import { OnchurchWorshipPptController } from '@/onchurch/worship-ppt/onchurch-worship-ppt.controller';
import { WorshipOrderGptService } from '@/onchurch/worship-ppt/worship-order-gpt.service';

@Module({
  imports: [OnchurchChurchModule, OnchurchUserModule],
  controllers: [OnchurchWorshipPptController],
  providers: [OnchurchExtractWorshipOrderUseCase, OnchurchAiUsageRepository, WorshipOrderGptService],
})
export class OnchurchWorshipPptModule {}
