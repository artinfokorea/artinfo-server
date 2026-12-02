import { createHash, randomBytes } from 'crypto';
import { Inject, Injectable } from '@nestjs/common';
import { RedisRepository } from '@/common/redis/redis-repository.service';
import { IOnchurchAuthRepository, ONCHURCH_AUTH_REPOSITORY } from '@/onchurch/auth/domain/repository/onchurch-auth.repository.interface';
import { refreshResultKey } from '@/onchurch/auth/application/usecase/onchurch-refresh-tokens.usecase';

const TICKET_TTL_SEC = 60;

/**
 * 로그아웃. 관리자 페이지와 교회 자체 도메인은 쿠키가 따로라, 먼저 로그아웃한 쪽에서 받은 확인값(ticket)으로 다른 쪽도 로그아웃한다.
 * 확인값은 같은 사용자의 세션에만 통하므로, 링크로 남을 로그아웃시킬 수 없다.
 */
@Injectable()
export class OnchurchLogoutUseCase {
  constructor(
    @Inject(ONCHURCH_AUTH_REPOSITORY) private readonly authRepository: IOnchurchAuthRepository,
    private readonly redisRepository: RedisRepository,
  ) {}

  /** 이미 끝났거나 없는 세션이면 null */
  async logout(refreshToken: string): Promise<string | null> {
    const session = await this.authRepository.findActiveSession(refreshToken);
    if (!session) return null;
    await this.revoke(refreshToken);

    const ticket = randomBytes(32).toString('base64url');
    await this.redisRepository.setValue({ key: this.key(ticket), value: { userId: session.userId }, ttl: TICKET_TTL_SEC });
    return ticket;
  }

  /** 다른 도메인에 남은 같은 계정의 세션을 끝낸다. 끝냈으면 true */
  async logoutPeer(ticket: string, refreshToken: string): Promise<boolean> {
    const value = (await this.redisRepository.takeByKey(this.key(ticket))) as { userId: number } | null;
    if (!value) return false;
    const session = await this.authRepository.findActiveSession(refreshToken);
    if (!session || session.userId !== value.userId) return false;
    await this.revoke(refreshToken);
    return true;
  }

  private async revoke(refreshToken: string): Promise<void> {
    await this.authRepository.revokeSession(refreshToken);
    // 방금 재발급한 결과가 남아 있으면 로그아웃 뒤에도 새 토큰을 받을 수 있다
    await this.redisRepository.delete(refreshResultKey(refreshToken));
  }

  private key(ticket: string): string {
    return `ONCHURCH:LOGOUT=${createHash('sha256').update(ticket).digest('base64url')}`;
  }
}
