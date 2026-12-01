import { createHash, randomBytes } from 'crypto';
import { Inject, Injectable } from '@nestjs/common';
import { RedisRepository } from '@/common/redis/redis-repository.service';
import { OnchurchAuth } from '@/onchurch/auth/domain/entity/onchurch-auth.entity';
import { OnchurchHandoffInvalid, OnchurchHandoffNotAllowed } from '@/onchurch/auth/domain/exception/onchurch-auth.exception';
import { IOnchurchAuthRepository, ONCHURCH_AUTH_REPOSITORY } from '@/onchurch/auth/domain/repository/onchurch-auth.repository.interface';
import { OnchurchChurch } from '@/onchurch/church/domain/entity/onchurch-church.entity';
import { IOnchurchChurchRepository, ONCHURCH_CHURCH_REPOSITORY } from '@/onchurch/church/domain/repository/onchurch-church.repository.interface';
import { ONCHURCH_USER_ROLE, OnchurchUser } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';

/** church = 관리자 페이지 → 교회 자체 도메인, admin = 교회 자체 도메인 → 관리자 페이지 */
export const ONCHURCH_HANDOFF_TARGETS = ['church', 'admin'] as const;
export type OnchurchHandoffTarget = (typeof ONCHURCH_HANDOFF_TARGETS)[number];

interface Handoff {
  userId: number;
  churchId: number;
  target: OnchurchHandoffTarget;
  challenge: string;
}

const ROOT_ORIGIN = 'https://everychurch.co.kr';
const CODE_TTL_SEC = 60;
const CONSOLE_ROLES: ONCHURCH_USER_ROLE[] = [ONCHURCH_USER_ROLE.OWNER, ONCHURCH_USER_ROLE.ADMIN, ONCHURCH_USER_ROLE.MASTER];

const sha256 = (value: string) => createHash('sha256').update(value).digest('base64url');

/**
 * 쿠키를 함께 쓸 수 없는 두 도메인(관리자 페이지 ↔ 교회 자체 도메인) 사이에서 로그인을 이어 준다.
 * 도착 사이트가 만든 비밀값(verifier)의 해시(challenge)를 코드에 묶으므로, 코드만 가로채거나 남에게 심어서는 쓸 수 없다.
 */
@Injectable()
export class OnchurchHandoffUseCase {
  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    @Inject(ONCHURCH_AUTH_REPOSITORY) private readonly authRepository: IOnchurchAuthRepository,
    @Inject(ONCHURCH_CHURCH_REPOSITORY) private readonly churchRepository: IOnchurchChurchRepository,
    private readonly redisRepository: RedisRepository,
  ) {}

  async issue(input: {
    userId: number;
    refreshToken: string;
    churchSlug: string;
    target: OnchurchHandoffTarget;
    challenge: string;
    origin: string | undefined;
  }): Promise<string> {
    const church = await this.churchRepository.findBySlug(input.churchSlug);
    const siteOrigin = this.siteOrigin(church);
    if (!church || !siteOrigin) throw new OnchurchHandoffNotAllowed();
    if (input.origin !== (input.target === 'church' ? ROOT_ORIGIN : siteOrigin)) throw new OnchurchHandoffNotAllowed();

    // access 토큰은 1시간짜리이고 서명 키를 다른 서비스와 함께 쓴다.
    // 그것만으로 새 로그인을 만들어 주지 않도록 온교회 로그인 세션이 실제로 있는지 확인한다.
    const session = await this.authRepository.findSession(input.userId, input.refreshToken);
    if (!session || session.refreshTokenExpiresIn.getTime() <= Date.now()) throw new OnchurchHandoffNotAllowed();

    const user = await this.userRepository.findOneOrThrowById(input.userId);
    if (!this.isAllowed(user, church, input.target)) throw new OnchurchHandoffNotAllowed();

    const code = randomBytes(32).toString('base64url');
    const value: Handoff = { userId: user.id, churchId: church.id, target: input.target, challenge: input.challenge };
    await this.redisRepository.setValue({ key: this.key(code), value, ttl: CODE_TTL_SEC });
    return code;
  }

  async redeem(input: { code: string; verifier: string; origin: string | undefined }): Promise<OnchurchAuth> {
    // 맞든 틀리든 한 번 쓰면 없어진다
    const handoff = (await this.redisRepository.takeByKey(this.key(input.code))) as Handoff | null;
    if (!handoff || sha256(input.verifier) !== handoff.challenge) throw new OnchurchHandoffInvalid();

    const church = await this.churchRepository.findById(handoff.churchId);
    const siteOrigin = this.siteOrigin(church);
    if (!church || !siteOrigin) throw new OnchurchHandoffInvalid();
    if (input.origin !== (handoff.target === 'church' ? siteOrigin : ROOT_ORIGIN)) throw new OnchurchHandoffInvalid();

    const user = await this.userRepository.findOneOrThrowById(handoff.userId);
    if (!this.isAllowed(user, church, handoff.target)) throw new OnchurchHandoffInvalid();
    return this.authRepository.create({ userId: user.id }, user);
  }

  /** 아이디·비밀번호 로그인(OnchurchLoginUseCase)과 같은 기준. 관리자 페이지는 교회 소속까지 함께 본다 */
  private isAllowed(user: OnchurchUser, church: OnchurchChurch, target: OnchurchHandoffTarget): boolean {
    const belongs = user.churchId === church.id || church.ownerId === user.id;
    return belongs && (target === 'church' || CONSOLE_ROLES.includes(user.role));
  }

  private siteOrigin(church: OnchurchChurch | null): string | null {
    const host = church?.customDomain?.trim().toLowerCase();
    return host ? `https://${host}` : null;
  }

  private key(code: string): string {
    return `ONCHURCH:HANDOFF=${sha256(code)}`;
  }
}
