import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { ONCHURCH_WORSHIP_PPT_QUEUE, OnchurchWorshipPptJobUseCase, OnchurchWorshipPptQueueJob } from '@/onchurch/worship-ppt/onchurch-worship-ppt-job.usecase';

/** 주보 → PPT 작업 워커. GPT 호출과 악보 이미지로 무거워서 동시에 두 개까지만 만든다. */
@Processor(ONCHURCH_WORSHIP_PPT_QUEUE, { concurrency: 2 })
export class OnchurchWorshipPptJobProcessor extends WorkerHost {
  constructor(private readonly useCase: OnchurchWorshipPptJobUseCase) {
    super();
  }

  async process(job: Job<OnchurchWorshipPptQueueJob>): Promise<void> {
    await this.useCase.process(job.data.jobId);
  }
}
