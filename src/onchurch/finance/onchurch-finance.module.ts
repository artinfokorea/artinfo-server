import { Module } from '@nestjs/common';
import { OnchurchChurchModule } from '@/onchurch/church/onchurch-church.module';
import { OnchurchFinanceController } from '@/onchurch/finance/onchurch-finance.controller';
import { OnchurchFinanceRepository } from '@/onchurch/finance/onchurch-finance.repository';
import { OnchurchFinanceUseCase } from '@/onchurch/finance/onchurch-finance.usecase';

/** 교회 재정 장부(수입·지출, 월·연 보고, 헌금자별 합계) */
@Module({
  imports: [OnchurchChurchModule],
  controllers: [OnchurchFinanceController],
  providers: [OnchurchFinanceRepository, OnchurchFinanceUseCase],
})
export class OnchurchFinanceModule {}
