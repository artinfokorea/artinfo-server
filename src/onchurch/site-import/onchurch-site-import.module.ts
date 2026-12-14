import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { OnchurchChurchModule } from '@/onchurch/church/onchurch-church.module';
import { OnchurchImportModule } from '@/onchurch/importer/onchurch-import.module';
import { OnchurchSiteImportController } from '@/onchurch/site-import/onchurch-site-import.controller';
import { OnchurchSiteImportProcessor } from '@/onchurch/site-import/onchurch-site-import.processor';
import { ONCHURCH_SITE_IMPORT_QUEUE, OnchurchSiteImportUseCase } from '@/onchurch/site-import/onchurch-site-import.usecase';
import { SiteExtractor } from '@/onchurch/site-import/site-extractor';
import { SiteFetcher } from '@/onchurch/site-import/site-fetcher';
import { SiteRenderer } from '@/onchurch/site-import/site-renderer';
import { SiteImportGptService } from '@/onchurch/site-import/site-import-gpt.service';
import { SiteImportRepository } from '@/onchurch/site-import/site-import.repository';

@Module({
  imports: [OnchurchChurchModule, OnchurchImportModule, BullModule.registerQueue({ name: ONCHURCH_SITE_IMPORT_QUEUE })],
  controllers: [OnchurchSiteImportController],
  providers: [OnchurchSiteImportUseCase, OnchurchSiteImportProcessor, SiteImportRepository, SiteExtractor, SiteFetcher, SiteRenderer, SiteImportGptService],
})
export class OnchurchSiteImportModule {}
