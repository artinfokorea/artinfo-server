import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { SystemService } from '@/system/service/system.service';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { BulkSmsResult } from '@/onchurch/master/presentation/dto/response/onchurch-bulk-sms-result.response';
import { IOnchurchSmsLogRepository, ONCHURCH_SMS_LOG_REPOSITORY } from '@/onchurch/master/domain/repository/onchurch-sms-log.repository.interface';
import { OnchurchSmsRecipientResult } from '@/onchurch/master/domain/entity/onchurch-sms-log.entity';
import {
  IOnchurchAlimtalkTemplateRepository,
  ONCHURCH_ALIMTALK_TEMPLATE_REPOSITORY,
} from '@/onchurch/master/domain/repository/onchurch-alimtalk-template.repository.interface';
import { normalizePhone } from '@/onchurch/master/application/usecase/onchurch-send-bulk-sms.usecase';
import { renderAlimtalk } from '@/onchurch/alimtalk/onchurch-alimtalk';

@Injectable()
export class OnchurchSendBulkAlimtalkUseCase {
  private readonly logger = new Logger(OnchurchSendBulkAlimtalkUseCase.name);

  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY)
    private readonly userRepository: IOnchurchUserRepository,
    @Inject(ONCHURCH_ALIMTALK_TEMPLATE_REPOSITORY)
    private readonly templateRepository: IOnchurchAlimtalkTemplateRepository,
    @Inject(ONCHURCH_SMS_LOG_REPOSITORY)
    private readonly smsLogRepository: IOnchurchSmsLogRepository,
    private readonly systemService: SystemService,
  ) {}

  // 저장된 알림톡 템플릿으로 여러 번호에 같은 변수 값을 채워 보낸다.
  // 카카오톡 미사용 등으로 알림톡이 실패하면 CoolSMS 가 같은 문구로 문자 대체 발송한다.
  async execute(userId: number, params: { templateRowId: number; variables: Record<string, string>; recipients: string[] }): Promise<BulkSmsResult> {
    const user = await this.userRepository.findOneOrThrowById(userId);
    if (user.role !== ONCHURCH_USER_ROLE.MASTER) {
      throw new ForbiddenException('마스터 권한이 필요합니다.');
    }

    const row = await this.templateRepository.findById(params.templateRowId);
    if (!row) throw new NotFoundException('저장된 알림톡 템플릿을 찾을 수 없습니다.');

    // 발송 직전에 CoolSMS 에서 최신 본문·변수·검수 상태를 다시 확인한다.
    const live = await this.systemService.getKakaoAlimtalkTemplate(row.templateId);
    if (!live) throw new BadRequestException('CoolSMS에서 템플릿을 찾을 수 없습니다. 템플릿 ID를 확인해주세요.');
    if (live.status !== 'APPROVED') {
      throw new BadRequestException('카카오 검수 승인이 끝난 템플릿만 발송할 수 있습니다.');
    }

    const missing = live.variables.filter(name => !(params.variables[name] ?? '').trim());
    if (missing.length > 0) {
      throw new BadRequestException(`변수 값을 입력해주세요: ${missing.join(', ')}`);
    }
    // 템플릿에 있는 변수만 보낸다.
    const variables = Object.fromEntries(live.variables.map(name => [name, params.variables[name].trim()]));
    const text = renderAlimtalk(live.content, variables);

    const seen = new Set<string>();
    const candidates: { phone: string; valid: boolean }[] = [];
    for (const raw of params.recipients) {
      const normalized = normalizePhone(raw);
      if (!normalized.phone || seen.has(normalized.phone)) continue;
      seen.add(normalized.phone);
      candidates.push(normalized);
    }

    const results: OnchurchSmsRecipientResult[] = [];
    let sent = 0;
    let failed = 0;
    let excluded = 0;

    for (const c of candidates) {
      if (!c.valid) {
        results.push({ phone: c.phone, status: 'excluded', reason: '유효하지 않은 휴대폰 번호' });
        excluded += 1;
        continue;
      }
      try {
        await this.systemService.sendAlimtalk(c.phone, live.templateId, variables, { pfId: live.channelId, text, smsFallback: true });
        results.push({ phone: c.phone, status: 'sent', reason: null });
        sent += 1;
      } catch (err) {
        this.logger.error(`알림톡 발송 실패: ${c.phone}`, err as any);
        results.push({ phone: c.phone, status: 'failed', reason: (err as Error)?.message ?? '발송 실패' });
        failed += 1;
      }
    }

    const total = candidates.length;
    await this.smsLogRepository.create({
      channel: 'alimtalk',
      senderId: user.id,
      senderName: user.name,
      subject: row.title,
      content: text,
      results,
      total,
      sent,
      failed,
      excluded,
    });

    return { total, sent, failed, excluded, results };
  }
}
