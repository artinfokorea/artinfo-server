import { OnchurchAuth, OnchurchAuthCreator } from '@/onchurch/auth/domain/entity/onchurch-auth.entity';
import { OnchurchUser } from '@/onchurch/user/domain/entity/onchurch-user.entity';

export const ONCHURCH_AUTH_REPOSITORY = Symbol('ONCHURCH_AUTH_REPOSITORY');

export interface IOnchurchAuthRepository {
  create(creator: OnchurchAuthCreator, user: OnchurchUser): Promise<OnchurchAuth>;
  /** 이 사용자의 로그인 세션. 없으면 null (만료 여부는 호출한 쪽에서 본다) */
  findSession(userId: number, refreshToken: string): Promise<OnchurchAuth | null>;
  renewAccessToken(user: OnchurchUser, accessToken: string, refreshToken: string): Promise<OnchurchAuth>;
  renewTokens(user: OnchurchUser, accessToken: string, refreshToken: string): Promise<OnchurchAuth>;
}
