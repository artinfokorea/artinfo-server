import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { clientIp } from '@/activity/domain/artinfo-activity-policy';
import { RedisRepository } from '@/common/redis/redis-repository.service';
import { SystemService } from '@/system/service/system.service';
import { buildSignupLinkSms, kstDay, normalizeMobile, SIGNUP_LINK_LIMITS, SIGNUP_LINK_SUBJECT } from '@/onchurch/landing-stats/signup-link';

const DAY_SECONDS = 86_400;

export class OnchurchSignupLinkInvalidPhone extends HttpException {
  constructor() {
    super({ code: 'ONCHURCH-SIGNUP-LINK-001', message: '휴대폰 번호를 다시 확인해 주세요.' }, HttpStatus.BAD_REQUEST);
  }
}

export class OnchurchSignupLinkTooMany extends HttpException {
  constructor() {
    super({ code: 'ONCHURCH-SIGNUP-LINK-002', message: '오늘은 더 보낼 수 없습니다. 이미 받은 문자의 링크를 눌러 주세요.' }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/** 비회원 공개 API — 번호는 하루 한도를 세는 Redis 키에만 하루 남고 DB 에는 저장하지 않는다 */
@Injectable()
export class OnchurchSignupLinkUseCase {
  private readonly logger = new Logger(OnchurchSignupLinkUseCase.name);

  constructor(
    private readonly redisRepository: RedisRepository,
    private readonly systemService: SystemService,
  ) {}

  async send(rawPhone: unknown, forwardedFor: string | undefined): Promise<void> {
    const phone = normalizeMobile(rawPhone);
    if (!phone) throw new OnchurchSignupLinkInvalidPhone();

    const day = kstDay(Date.now());
    const ip = clientIp(forwardedFor);
    const checks: [string, number][] = [
      [`ONCHURCH:SIGNUP-LINK:PHONE:${phone}:${day}`, SIGNUP_LINK_LIMITS.perPhone],
      [`ONCHURCH:SIGNUP-LINK:ALL:${day}`, SIGNUP_LINK_LIMITS.perDay],
      ...(ip ? ([[`ONCHURCH:SIGNUP-LINK:IP:${ip}:${day}`, SIGNUP_LINK_LIMITS.perIp]] as [string, number][]) : []),
    ];
    for (const [key, limit] of checks) {
      if ((await this.count(key)) > limit) throw new OnchurchSignupLinkTooMany();
    }

    await this.systemService.sendSMS(phone, buildSignupLinkSms(), SIGNUP_LINK_SUBJECT);
    this.logger.log(`가입 링크 문자 발송 ${phone.slice(0, 3)}****${phone.slice(-4)}`);
  }

  private async count(key: string): Promise<number> {
    const client = this.redisRepository.redisClient;
    const value = await client.incr(key);
    if (value === 1) await client.expire(key, DAY_SECONDS);
    return value;
  }
}
