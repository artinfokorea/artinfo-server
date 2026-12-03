import { Injectable } from '@nestjs/common';
import { Holy365UserRepository } from '@/holy365/user/infrastructure/holy365-user.repository';
import { Holy365TokenService } from '@/holy365/auth/infrastructure/holy365-token.service';
import { Holy365OAuthClient } from '@/holy365/auth/infrastructure/holy365-oauth-client.service';
import { Holy365AppleVerifier } from '@/holy365/auth/infrastructure/holy365-apple-verifier.service';
import { Holy365GoogleVerifier } from '@/holy365/auth/infrastructure/holy365-google-verifier.service';
import { appleDisplayName, HOLY365_APPLE_TYPE } from '@/holy365/auth/domain/service/holy365-apple';
import { Holy365Auth } from '@/holy365/auth/domain/entity/holy365-auth.entity';
import { HOLY365_LOCALE, Holy365User } from '@/holy365/user/domain/entity/holy365-user.entity';
import { normalizeDisplayName, normalizeEmail } from '@/holy365/auth/domain/service/holy365-credential-policy';
import { buildAuthorizeUrl, HOLY365_SNS_PROVIDER, isCallbackUri, isEnabledSnsProvider } from '@/holy365/auth/domain/service/holy365-oauth';
import { Holy365Errors } from '@/holy365/common/holy365.exception';
import * as bcrypt from 'bcrypt';
import { Holy365LoginThrottle, normalizeLoginId } from '@/holy365/auth/domain/service/holy365-password-login';
import { adminEmailsOf, HOLY365_ROLE, roleOnSignIn } from '@/holy365/user/domain/service/holy365-role';

export interface Holy365LoginResult {
  user: Holy365User;
  auth: Holy365Auth;
}

export const HOLY365_DEV_TYPE = 'dev';

export function localeOf(value: string | undefined): string {
  return value === HOLY365_LOCALE.EN ? HOLY365_LOCALE.EN : HOLY365_LOCALE.KO;
}

/** 가입·로그인은 소셜(구글·카카오·네이버)로만 — 처음 로그인하면 자동 가입(승인 대기), 관리자가 승인해야 로그인된다 */
@Injectable()
export class Holy365AuthUseCase {
  private readonly throttle = new Holy365LoginThrottle();

  constructor(
    private readonly userRepository: Holy365UserRepository,
    private readonly tokenService: Holy365TokenService,
    private readonly oauthClient: Holy365OAuthClient,
    private readonly appleVerifier: Holy365AppleVerifier,
    private readonly googleVerifier: Holy365GoogleVerifier,
  ) {}

  authorizeUrl(provider: HOLY365_SNS_PROVIDER, redirectUri: string, state: string): string {
    if (!isEnabledSnsProvider(provider)) throw Holy365Errors.snsNotConfigured();
    const credentials = this.oauthClient.credentials(provider);
    if (!credentials) throw Holy365Errors.snsNotConfigured();
    if (!isCallbackUri(redirectUri)) throw Holy365Errors.invalidRedirect();

    return buildAuthorizeUrl(provider, { clientId: credentials.clientId, redirectUri, state });
  }

  async snsLogin(input: { provider: HOLY365_SNS_PROVIDER; code: string; redirectUri: string; state: string; locale?: string }): Promise<Holy365LoginResult> {
    if (!isEnabledSnsProvider(input.provider)) throw Holy365Errors.snsNotConfigured();
    if (!isCallbackUri(input.redirectUri)) throw Holy365Errors.invalidRedirect();

    const profile = await this.oauthClient.fetchProfile(input.provider, input.code, input.redirectUri, input.state);

    let user = await this.userRepository.findBySns(input.provider, profile.snsId);
    if (!user) {
      user = await this.userRepository.create({
        name: normalizeDisplayName(profile.name) ?? (input.locale === HOLY365_LOCALE.EN ? 'Writer' : '필사자'),
        email: normalizeEmail(profile.email),
        snsType: input.provider,
        snsId: profile.snsId,
        iconImageUrl: profile.iconImageUrl,
        locale: localeOf(input.locale),
      });
    }

    return this.signIn(user);
  }

  /** iOS 앱 애플 로그인 — 앱이 받은 identity token 을 검증하고, 처음이면 가입 (이름은 첫 로그인 때만 앱이 보내 준다) */
  async appleLogin(input: { identityToken: string; givenName?: string; familyName?: string; locale?: string }): Promise<Holy365LoginResult> {
    // 로그인은 구글만 — 애플 로그인은 막는다 (iOS 앱은 구글 로그인을 쓴다)
    if (!isEnabledSnsProvider(HOLY365_APPLE_TYPE)) throw Holy365Errors.snsNotConfigured();
    const apple = await this.appleVerifier.verify(input.identityToken).catch(() => null);
    if (!apple) throw Holy365Errors.snsFailed();

    let user = await this.userRepository.findBySns(HOLY365_APPLE_TYPE, apple.sub);
    if (!user) {
      user = await this.userRepository.create({
        name: normalizeDisplayName(appleDisplayName(input.givenName, input.familyName)) ?? (input.locale === HOLY365_LOCALE.EN ? 'Writer' : '필사자'),
        email: normalizeEmail(apple.email),
        snsType: HOLY365_APPLE_TYPE,
        snsId: apple.sub,
        iconImageUrl: null,
        locale: localeOf(input.locale),
      });
    }

    return this.signIn(user);
  }

  /** iOS 앱 구글 로그인 — 앱이 받은 ID 토큰을 검증. 구글 사용자 ID 가 웹과 같아서 웹에서 구글로 가입한 계정으로 그대로 들어온다 */
  async googleNativeLogin(input: { idToken: string; locale?: string }): Promise<Holy365LoginResult> {
    const google = await this.googleVerifier.verify(input.idToken).catch(() => null);
    if (!google) throw Holy365Errors.snsFailed();

    let user = await this.userRepository.findBySns(HOLY365_SNS_PROVIDER.GOOGLE, google.sub);
    if (!user) {
      user = await this.userRepository.create({
        name: normalizeDisplayName(google.name) ?? (input.locale === HOLY365_LOCALE.EN ? 'Writer' : '필사자'),
        email: normalizeEmail(google.email),
        snsType: HOLY365_SNS_PROVIDER.GOOGLE,
        snsId: google.sub,
        iconImageUrl: google.picture,
        locale: localeOf(input.locale),
      });
    }

    return this.signIn(user);
  }

  /**
   * 로컬 개발용 로그인 — 소셜 키 없이 화면을 확인할 때. 서버 .env 에 HOLY365_DEV_LOGIN=true 를 명시했을 때만 열린다
   * (기본 차단, 배포 워크플로는 이 변수를 주입하지 않는다).
   */
  async devLogin(locale?: string): Promise<Holy365LoginResult> {
    if (process.env['HOLY365_DEV_LOGIN'] !== 'true') throw Holy365Errors.devLoginDisabled();

    let user = await this.userRepository.findBySns(HOLY365_DEV_TYPE, 'local');
    if (!user) {
      user = await this.userRepository.create({
        name: 'Dev',
        email: null,
        snsType: HOLY365_DEV_TYPE,
        snsId: 'local',
        iconImageUrl: null,
        locale: localeOf(locale),
        role: HOLY365_ROLE.ADMIN,
      });
    }

    return this.signIn(user);
  }

  /**
   * 승인된 사람만 토큰을 받는다 — 처음 들어온 사람은 계정만 만들어지고(pending) 관리자가 승인할 때까지 막힌다.
   * HOLY365_ADMIN_EMAILS 의 이메일이면 그 자리에서 admin 으로 올린다.
   */
  private async signIn(user: Holy365User): Promise<Holy365LoginResult> {
    const role = roleOnSignIn(user.role, user.email, adminEmailsOf(process.env['HOLY365_ADMIN_EMAILS']));
    if (role !== user.role) {
      await this.userRepository.update(user.id, { role });
      user.role = role;
    }

    return { user, auth: await this.tokenService.issue(user) };
  }

  /** 아이디 · 비밀번호 로그인 — 같은 아이디로 5번 틀리면 15분 잠금. 승인 규칙은 소셜 로그인과 같다 */
  async passwordLogin(input: { loginId: string; password: string }, now: number = Date.now()): Promise<Holy365LoginResult> {
    const loginId = normalizeLoginId(input.loginId);
    if (!loginId) throw Holy365Errors.invalidCredentials();
    if (this.throttle.isLocked(loginId, now)) throw Holy365Errors.tooManyLoginAttempts();

    const user = await this.userRepository.findByLoginIdWithPassword(loginId);
    const ok = !!user?.passwordHash && (await bcrypt.compare(input.password, user.passwordHash));
    if (!user || !ok) {
      this.throttle.fail(loginId, now);
      throw Holy365Errors.invalidCredentials();
    }
    this.throttle.succeed(loginId);
    delete (user as Partial<Holy365User>).passwordHash;

    return this.signIn(user);
  }

  refresh(refreshToken: string): Promise<Holy365Auth> {
    return this.tokenService.refresh(refreshToken, id => this.userRepository.findById(id));
  }

  logout(refreshToken: string): Promise<void> {
    return this.tokenService.revoke(refreshToken);
  }
}
