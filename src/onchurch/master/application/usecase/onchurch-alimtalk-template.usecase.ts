import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import {
  IOnchurchAlimtalkTemplateRepository,
  ONCHURCH_ALIMTALK_TEMPLATE_REPOSITORY,
} from '@/onchurch/master/domain/repository/onchurch-alimtalk-template.repository.interface';
import { OnchurchAlimtalkTemplate } from '@/onchurch/master/domain/entity/onchurch-alimtalk-template.entity';
import { KakaoAlimtalkTemplate, SystemService } from '@/system/service/system.service';

// 저장된 템플릿 + CoolSMS 에서 조회한 본문·변수·검수 상태(조회 실패 시 null).
export type AlimtalkTemplateWithDetail = OnchurchAlimtalkTemplate & { detail: KakaoAlimtalkTemplate | null };

async function assertMaster(userRepository: IOnchurchUserRepository, userId: number): Promise<void> {
  const user = await userRepository.findOneOrThrowById(userId);
  if (user.role !== ONCHURCH_USER_ROLE.MASTER) {
    throw new ForbiddenException('마스터 권한이 필요합니다.');
  }
}

async function fetchDetail(systemService: SystemService, templateId: string): Promise<KakaoAlimtalkTemplate | null> {
  try {
    return await systemService.getKakaoAlimtalkTemplate(templateId);
  } catch {
    return null;
  }
}

@Injectable()
export class OnchurchCreateAlimtalkTemplateUseCase {
  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    @Inject(ONCHURCH_ALIMTALK_TEMPLATE_REPOSITORY) private readonly templateRepository: IOnchurchAlimtalkTemplateRepository,
    private readonly systemService: SystemService,
  ) {}

  async execute(userId: number, params: { title: string; templateId: string }): Promise<AlimtalkTemplateWithDetail> {
    await assertMaster(this.userRepository, userId);

    if (await this.templateRepository.findByTemplateId(params.templateId)) {
      throw new ConflictException('이미 저장된 템플릿 ID입니다.');
    }

    // 오타로 저장했다가 발송 때 실패하지 않도록, 저장 시점에 CoolSMS 에 있는 템플릿인지 확인한다.
    const detail = await this.systemService.getKakaoAlimtalkTemplate(params.templateId);
    if (!detail) throw new BadRequestException('CoolSMS에서 템플릿을 찾을 수 없습니다. 템플릿 ID를 확인해주세요.');

    const id = await this.templateRepository.create({ ownerId: userId, title: params.title, templateId: params.templateId });
    const saved = await this.templateRepository.findById(id);
    if (!saved) throw new NotFoundException('템플릿 저장에 실패했습니다.');
    return Object.assign(saved, { detail });
  }
}

@Injectable()
export class OnchurchListAlimtalkTemplatesUseCase {
  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    @Inject(ONCHURCH_ALIMTALK_TEMPLATE_REPOSITORY) private readonly templateRepository: IOnchurchAlimtalkTemplateRepository,
    private readonly systemService: SystemService,
  ) {}

  // 템플릿 수가 적어(수 개) 매번 CoolSMS 에서 최신 본문·검수 상태를 함께 조회한다.
  async execute(userId: number): Promise<AlimtalkTemplateWithDetail[]> {
    await assertMaster(this.userRepository, userId);
    const templates = await this.templateRepository.findAll();
    const details = await Promise.all(templates.map(t => fetchDetail(this.systemService, t.templateId)));
    return templates.map((t, i) => Object.assign(t, { detail: details[i] }));
  }
}

@Injectable()
export class OnchurchDeleteAlimtalkTemplateUseCase {
  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    @Inject(ONCHURCH_ALIMTALK_TEMPLATE_REPOSITORY) private readonly templateRepository: IOnchurchAlimtalkTemplateRepository,
  ) {}

  async execute(userId: number, id: number): Promise<void> {
    await assertMaster(this.userRepository, userId);
    const template = await this.templateRepository.findById(id);
    if (!template) throw new NotFoundException('템플릿을 찾을 수 없습니다.');
    await this.templateRepository.deleteById(id);
  }
}
