import { BadRequestException, ForbiddenException, Inject, Injectable, Logger } from '@nestjs/common';
import { clientIp, isBotUserAgent } from '@/activity/domain/artinfo-activity-policy';
import { RedisRepository } from '@/common/redis/redis-repository.service';
import { ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { classifyChannel, describeEnvironment, isValidDateRange, MAX_REQUESTS_PER_IP_HOUR, normalizeTrack } from '@/onchurch/landing-stats/landing-visit';
import { LandingStatsReport, OnchurchLandingStatsRepository } from '@/onchurch/landing-stats/onchurch-landing-stats.repository';
import { OnchurchSignupLinkUseCase } from '@/onchurch/landing-stats/onchurch-signup-link.usecase';

const HOUR_SECONDS = 3600;

@Injectable()
export class OnchurchLandingStatsUseCase {
  private readonly logger = new Logger(OnchurchLandingStatsUseCase.name);

  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    private readonly repository: OnchurchLandingStatsRepository,
    private readonly redisRepository: RedisRepository,
    private readonly signupLink: OnchurchSignupLinkUseCase,
  ) {}

  /** 비회원이 보내는 공개 API — 받을 수 없는 요청은 오류 없이 조용히 버린다 */
  async track(body: unknown, userAgent: string | undefined, forwardedFor: string | undefined): Promise<void> {
    const track = normalizeTrack(body);
    if (!track || !userAgent || isBotUserAgent(userAgent)) return;
    if (!(await this.allow(clientIp(forwardedFor)))) return;
    await this.repository.save(track, classifyChannel(track.source), describeEnvironment(userAgent));
  }

  async report(userId: number, request: { from: string; to: string; channel?: string; environment?: string; version?: string }): Promise<LandingStatsReport> {
    const user = await this.userRepository.findOneOrThrowById(userId);
    if (user.role !== ONCHURCH_USER_ROLE.MASTER) throw new ForbiddenException('마스터 권한이 필요합니다.');
    if (!isValidDateRange(request.from, request.to)) throw new BadRequestException('조회 기간은 180일 이내로 골라 주세요.');
    const report = await this.repository.report({
      from: request.from,
      to: request.to,
      channel: request.channel || null,
      environment: request.environment || null,
      version: request.version || null,
    });
    // 문자를 받은 기기와 가입한 기기가 달라도 번호로 맞춰 본다(기간만 적용)
    try {
      report.signupLink.signedUpByPhone = await this.signupLink.countRecipients(await this.repository.signupPhones(request.from, request.to));
    } catch (error) {
      this.logger.warn(`가입 링크 문자 가입 확인을 건너뜀: ${error instanceof Error ? error.message : String(error)}`);
    }
    return report;
  }

  /** 통신사 공용 IP 로 광고 방문자가 몰려도 걸리지 않게 넉넉히 둔다. IP 는 Redis 에만 한 시간 남고 DB 에는 저장하지 않는다 */
  private async allow(ip: string | null): Promise<boolean> {
    if (!ip) return true;
    const key = `ONCHURCH:LANDING:${ip}:${Math.floor(Date.now() / (HOUR_SECONDS * 1000))}`;
    try {
      const count = await this.redisRepository.redisClient.incr(key);
      if (count === 1) await this.redisRepository.redisClient.expire(key, HOUR_SECONDS);
      return count <= MAX_REQUESTS_PER_IP_HOUR;
    } catch (error) {
      this.logger.warn(`요청 수 확인을 건너뜀: ${error instanceof Error ? error.message : String(error)}`);
      return true;
    }
  }
}
