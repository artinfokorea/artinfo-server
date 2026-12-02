import { OnchurchAuth, OnchurchAuthCreator } from '@/onchurch/auth/domain/entity/onchurch-auth.entity';
import { OnchurchUser } from '@/onchurch/user/domain/entity/onchurch-user.entity';

export const ONCHURCH_AUTH_REPOSITORY = Symbol('ONCHURCH_AUTH_REPOSITORY');

export interface IOnchurchAuthRepository {
  create(creator: OnchurchAuthCreator, user: OnchurchUser): Promise<OnchurchAuth>;
  /** 이 사용자의 로그인 세션. 없으면 null (만료 여부는 호출한 쪽에서 본다) */
  findSession(userId: number, refreshToken: string): Promise<OnchurchAuth | null>;
  /** 로그아웃·만료되지 않은 세션. 없으면 null */
  findActiveSession(refreshToken: string): Promise<OnchurchAuth | null>;
  /** 세션을 끝낸다. 마스터의 최근 활동이 이 기록을 쓰므로 지우지 않고 만료시킨다 */
  revokeSession(refreshToken: string): Promise<void>;
  renewAccessToken(user: OnchurchUser, refreshToken: string): Promise<OnchurchAuth>;
  renewTokens(user: OnchurchUser, refreshToken: string): Promise<OnchurchAuth>;
}
