import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { ONCHURCH_SITE_IMPORT_QUEUE, OnchurchSiteImportQueueJob, OnchurchSiteImportUseCase } from '@/onchurch/site-import/onchurch-site-import.usecase';

/** 기존 홈페이지 가져오기 워커. 다른 사이트를 여러 번 읽고 AI 를 불러 무거우므로 동시에 두 개까지만. */
@Processor(ONCHURCH_SITE_IMPORT_QUEUE, { concurrency: 2 })
export class OnchurchSiteImportProcessor extends WorkerHost {
  constructor(private readonly useCase: OnchurchSiteImportUseCase) {
    super();
  }

  async process(job: Job<OnchurchSiteImportQueueJob>): Promise<void> {
    await this.useCase.process(job.data.jobId, job.data.kind);
  }
}
