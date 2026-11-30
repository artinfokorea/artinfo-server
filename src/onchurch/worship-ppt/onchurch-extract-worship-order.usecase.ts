import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { UploadFile } from '@/common/type/type';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { OnchurchAiUsageRepository } from '@/onchurch/worship-ppt/onchurch-ai-usage.repository';
import { WorshipOrderExtraction } from '@/onchurch/worship-ppt/worship-order';
import { WorshipOrderGptService } from '@/onchurch/worship-ppt/worship-order-gpt.service';

const USAGE_KIND = 'worship-order';
const DAILY_LIMIT = 20;
const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

/** 주보 파일에서 예배 순서를 뽑는다. 시험 기간이라 소유자가 테스트 계정인 교회만 쓸 수 있다. */
@Injectable()
export class OnchurchExtractWorshipOrderUseCase {
  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    private readonly managerResolver: OnchurchChurchManagerResolver,
    private readonly usage: OnchurchAiUsageRepository,
    private readonly gpt: WorshipOrderGptService,
  ) {}

  async execute(userId: number, file: UploadFile | undefined): Promise<WorshipOrderExtraction & { remaining: number }> {
    const church = await this.managerResolver.resolveManagedChurch(userId);
    if (!church) throw new ForbiddenException('교회 관리자만 사용할 수 있습니다.');
    const owner = await this.userRepository.findOneOrThrowById(church.ownerId);
    if (!owner.isTest) throw new ForbiddenException('아직 준비 중인 기능입니다.');

    if (!file) throw new BadRequestException('주보 파일을 올려 주세요.');
    if (!ALLOWED_TYPES.includes(file.mimetype)) throw new BadRequestException('PDF, JPG, PNG, WEBP 파일만 올릴 수 있습니다.');

    const used = await this.usage.countToday(church.id, USAGE_KIND);
    if (used >= DAILY_LIMIT) {
      throw new HttpException(`하루 ${DAILY_LIMIT}번까지 사용할 수 있어요. 내일 다시 시도해 주세요.`, HttpStatus.TOO_MANY_REQUESTS);
    }

    // 분석에 실패해도 비용은 들기 때문에 호출 전에 기록한다.
    await this.usage.record(church.id, userId, USAGE_KIND);
    const extraction = await this.gpt.extract(file.buffer, file.mimetype, file.originalname);
    return { ...extraction, remaining: DAILY_LIMIT - used - 1 };
  }
}
