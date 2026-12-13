import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { UploadFile } from '@/common/type/type';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { OnchurchAiUsageRepository } from '@/onchurch/worship-ppt/onchurch-ai-usage.repository';
import { WorshipOrderExtraction } from '@/onchurch/worship-ppt/worship-order';
import { WorshipOrderGptService } from '@/onchurch/worship-ppt/worship-order-gpt.service';

const USAGE_KIND = 'worship-order';
const MONTHLY_LIMIT = 10;
const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

/** 주보 파일에서 예배 순서를 뽑는다. 일반 교회에는 월간 사용 한도를 적용한다. */
@Injectable()
export class OnchurchExtractWorshipOrderUseCase {
  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    private readonly managerResolver: OnchurchChurchManagerResolver,
    private readonly usage: OnchurchAiUsageRepository,
    private readonly gpt: WorshipOrderGptService,
  ) {}

  async getUsage(userId: number): Promise<{ limit: number | null; remaining: number | null; used: number }> {
    const { church, isTest } = await this.getManagedChurch(userId);
    const used = await this.usage.countThisMonth(church.id, USAGE_KIND);
    if (isTest) return { limit: null, remaining: null, used };
    return { limit: MONTHLY_LIMIT, remaining: Math.max(0, MONTHLY_LIMIT - used), used };
  }

  async execute(userId: number, file: UploadFile | undefined): Promise<WorshipOrderExtraction & { remaining: number | null }> {
    const { remaining } = await this.reserve(userId, file);
    const extraction = await this.gpt.extract(file!.buffer, file!.mimetype, file!.originalname);
    return { ...extraction, remaining };
  }

  /** 파일을 확인하고 이번 달 사용 횟수를 하나 쓴다. 분석에 실패해도 비용이 발생할 수 있으므로 GPT 호출 전에 기록한다. */
  async reserve(userId: number, file: UploadFile | undefined) {
    const { church, isTest } = await this.getManagedChurch(userId);
    if (!file) throw new BadRequestException('주보 파일을 올려 주세요.');
    if (!ALLOWED_TYPES.includes(file.mimetype)) throw new BadRequestException('PDF, JPG, PNG, WEBP 파일만 올릴 수 있습니다.');

    let remaining: number | null = null;
    if (isTest) {
      await this.usage.record(church.id, userId, USAGE_KIND);
    } else {
      remaining = await this.usage.reserveThisMonth(church.id, userId, USAGE_KIND, MONTHLY_LIMIT);
      if (remaining === null) {
        throw new HttpException(`이번 달 주보 분석 ${MONTHLY_LIMIT}회를 모두 사용했어요. 다음 달에 다시 이용할 수 있어요.`, HttpStatus.TOO_MANY_REQUESTS);
      }
    }
    return { church, isTest, remaining };
  }

  async getManagedChurch(userId: number) {
    const church = await this.managerResolver.resolveManagedChurch(userId, 'ppt');
    if (!church) throw new ForbiddenException('교회 관리자만 사용할 수 있습니다.');
    const owner = await this.userRepository.findOneOrThrowById(church.ownerId);
    return { church, isTest: owner.isTest };
  }
}
