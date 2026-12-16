import { RestApiController, RestApiPost, RestApiPut } from '@/common/decorator/rest-api';
import { Body, Headers, Param, ParseIntPipe } from '@nestjs/common';
import { OnchurchSignupUseCase } from '@/onchurch/auth/application/usecase/onchurch-signup.usecase';
import { OnchurchSignupWithChurchUseCase } from '@/onchurch/auth/application/usecase/onchurch-signup-with-church.usecase';
import { OnchurchCheckLoginIdUseCase } from '@/onchurch/auth/application/usecase/onchurch-check-login-id.usecase';
import { OnchurchLoginUseCase } from '@/onchurch/auth/application/usecase/onchurch-login.usecase';
import { OnchurchAppLoginUseCase } from '@/onchurch/auth/application/usecase/onchurch-app-login.usecase';
import { OnchurchAppLoginRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-app-login.request';
import { OnchurchAppLoginResponse } from '@/onchurch/auth/presentation/dto/response/onchurch-app-login.response';
import { OnchurchRefreshTokensUseCase } from '@/onchurch/auth/application/usecase/onchurch-refresh-tokens.usecase';
import { OnchurchSendVerificationUseCase } from '@/onchurch/auth/application/usecase/onchurch-send-verification.usecase';
import { OnchurchVerifyCodeUseCase } from '@/onchurch/auth/application/usecase/onchurch-verify-code.usecase';
import { OnchurchFindLoginIdsUseCase } from '@/onchurch/auth/application/usecase/onchurch-find-login-ids.usecase';
import { OnchurchResetPasswordUseCase } from '@/onchurch/auth/application/usecase/onchurch-reset-password.usecase';
import { OnchurchSignupRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-signup.request';
import { OnchurchSignupWithChurchRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-signup-with-church.request';
import { OnchurchLoginRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-login.request';
import { OnchurchRefreshTokensRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-refresh-tokens.request';
import { OnchurchSendVerificationRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-send-verification.request';
import { OnchurchVerifyCodeRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-verify-code.request';
import { OnchurchFindLoginIdsRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-find-login-ids.request';
import { OnchurchResetPasswordRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-reset-password.request';
import { OnchurchAuthTokensResponse } from '@/onchurch/auth/presentation/dto/response/onchurch-auth-tokens.response';
import { OnchurchSendVerificationResponse, OnchurchVerifyCodeResponse } from '@/onchurch/auth/presentation/dto/response/onchurch-send-verification.response';
import { OnchurchFindLoginIdsResponse } from '@/onchurch/auth/presentation/dto/response/onchurch-find-login-ids.response';
import { OnchurchCheckLoginIdRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-check-login-id.request';
import { OnchurchCheckLoginIdResponse } from '@/onchurch/auth/presentation/dto/response/onchurch-check-login-id.response';
import { OkResponse } from '@/common/response/ok.response';
import { OnchurchWithdrawUseCase } from '@/onchurch/auth/application/usecase/onchurch-withdraw.usecase';
import { OnchurchWithdrawRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-withdraw.request';
import { OnchurchImpersonateUseCase } from '@/onchurch/auth/application/usecase/onchurch-impersonate.usecase';
import { OnchurchHandoffUseCase } from '@/onchurch/auth/application/usecase/onchurch-handoff.usecase';
import { OnchurchIssueHandoffRequest, OnchurchRedeemHandoffRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-handoff.request';
import { OnchurchHandoffResponse } from '@/onchurch/auth/presentation/dto/response/onchurch-handoff.response';
import { OnchurchLogoutUseCase } from '@/onchurch/auth/application/usecase/onchurch-logout.usecase';
import { OnchurchLogoutRequest, OnchurchPeerLogoutRequest } from '@/onchurch/auth/presentation/dto/request/onchurch-logout.request';
import { OnchurchLogoutResponse, OnchurchPeerLogoutResponse } from '@/onchurch/auth/presentation/dto/response/onchurch-logout.response';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { UserSignature } from '@/common/type/type';
import { USER_TYPE } from '@/user/entity/user.entity';

@RestApiController('/onchurch/auths', 'Onchurch Auth')
export class OnchurchAuthController {
  constructor(
    private readonly signupUseCase: OnchurchSignupUseCase,
    private readonly signupWithChurchUseCase: OnchurchSignupWithChurchUseCase,
    private readonly checkLoginIdUseCase: OnchurchCheckLoginIdUseCase,
    private readonly loginUseCase: OnchurchLoginUseCase,
    private readonly refreshTokensUseCase: OnchurchRefreshTokensUseCase,
    private readonly sendVerificationUseCase: OnchurchSendVerificationUseCase,
    private readonly verifyCodeUseCase: OnchurchVerifyCodeUseCase,
    private readonly findLoginIdsUseCase: OnchurchFindLoginIdsUseCase,
    private readonly resetPasswordUseCase: OnchurchResetPasswordUseCase,
    private readonly appLoginUseCase: OnchurchAppLoginUseCase,
    private readonly withdrawUseCase: OnchurchWithdrawUseCase,
    private readonly handoffUseCase: OnchurchHandoffUseCase,
    private readonly impersonateUseCase: OnchurchImpersonateUseCase,
    private readonly logoutUseCase: OnchurchLogoutUseCase,
  ) {}

  @RestApiPost(OnchurchSendVerificationResponse, { path: '/verifications/mobile', description: '온처치 휴대폰 인증번호 발송' })
  async sendVerification(@Body() request: OnchurchSendVerificationRequest) {
    await this.sendVerificationUseCase.execute(request.phone);

    return new OnchurchSendVerificationResponse(true);
  }

  @RestApiPut(OnchurchVerifyCodeResponse, { path: '/verifications/mobile', description: '온처치 휴대폰 인증번호 검증' })
  async verifyCode(@Body() request: OnchurchVerifyCodeRequest) {
    await this.verifyCodeUseCase.execute(request.phone, request.code);

    return new OnchurchVerifyCodeResponse(true);
  }

  @RestApiPost(OnchurchFindLoginIdsResponse, { path: '/find-id', description: '온처치 아이디 찾기 (휴대폰 인증 후 해당 연락처의 아이디 목록 반환)' })
  async findLoginIds(@Body() request: OnchurchFindLoginIdsRequest) {
    const accounts = await this.findLoginIdsUseCase.execute(request.phone, (request.churchSlug ?? '').trim() || null);

    return new OnchurchFindLoginIdsResponse(accounts);
  }

  @RestApiPut(OkResponse, { path: '/reset-password', description: '온처치 비밀번호 재설정 (아이디+휴대폰 인증 후 새 비밀번호 설정)' })
  async resetPassword(@Body() request: OnchurchResetPasswordRequest) {
    await this.resetPasswordUseCase.execute({
      loginId: request.loginId,
      phone: request.phone,
      newPassword: request.newPassword,
      churchSlug: (request.churchSlug ?? '').trim() || null,
    });

    return new OkResponse();
  }

  @RestApiPost(OnchurchCheckLoginIdResponse, { path: '/check-id', description: '온처치 아이디 중복 확인 (available=true면 사용 가능)' })
  async checkLoginId(@Body() request: OnchurchCheckLoginIdRequest) {
    const available = await this.checkLoginIdUseCase.execute(request.loginId);

    return new OnchurchCheckLoginIdResponse(available);
  }

  @RestApiPost(OnchurchAuthTokensResponse, { path: '/sign-up', description: '온처치 회원가입' })
  async signup(@Body() request: OnchurchSignupRequest) {
    const auth = await this.signupUseCase.execute(request.toCommand());

    return new OnchurchAuthTokensResponse(auth);
  }

  @RestApiPost(OnchurchAuthTokensResponse, {
    path: '/sign-up-with-church',
    description: '온처치 랜딩 위저드 통합 가입 (교회 정보 입력 후 계정 자동 생성 + 자동 공개)',
  })
  async signupWithChurch(@Body() request: OnchurchSignupWithChurchRequest) {
    const auth = await this.signupWithChurchUseCase.execute(request.toCommand());

    return new OnchurchAuthTokensResponse(auth);
  }

  @RestApiPost(OnchurchAuthTokensResponse, { path: '/login', description: '온처치 로그인' })
  async login(@Body() request: OnchurchLoginRequest) {
    const auth = await this.loginUseCase.execute(request.toCommand());

    return new OnchurchAuthTokensResponse(auth);
  }

  @RestApiPost(OnchurchAppLoginResponse, { path: '/app-login', description: '온처치 앱 로그인 (교회를 묻지 않고, 계정의 교회를 토큰과 함께 반환)' })
  async appLogin(@Body() request: OnchurchAppLoginRequest) {
    const { auth, church } = await this.appLoginUseCase.execute({ userId: request.userId, password: request.password });

    return new OnchurchAppLoginResponse(auth, church);
  }

  @RestApiPost(OkResponse, { path: '/withdraw', description: '온처치 회원 탈퇴 (비밀번호 확인 후 계정·개인정보 파기)', auth: [USER_TYPE.CLIENT] })
  async withdraw(@AuthSignature() signature: UserSignature, @Body() request: OnchurchWithdrawRequest) {
    await this.withdrawUseCase.execute(signature.id, request.password);

    return new OkResponse();
  }

  @RestApiPost(OnchurchHandoffResponse, {
    path: '/handoffs',
    description: '온처치 관리자 페이지 ↔ 교회 자체 도메인 로그인 연결 코드 발급 (60초, 1회용)',
    auth: [USER_TYPE.CLIENT],
  })
  async issueHandoff(@AuthSignature() signature: UserSignature, @Body() request: OnchurchIssueHandoffRequest, @Headers('origin') origin: string | undefined) {
    const { churchSlug, target, challenge, refreshToken } = request;

    return new OnchurchHandoffResponse(await this.handoffUseCase.issue({ userId: signature.id, churchSlug, target, challenge, refreshToken, origin }));
  }

  @RestApiPost(OnchurchAuthTokensResponse, {
    path: '/impersonate/:churchId',
    description: '마스터 전용 — 고른 교회의 관리자 페이지에 그 교회 대표 계정으로 들어가는 로그인 발급',
    auth: [USER_TYPE.CLIENT],
  })
  async impersonate(@AuthSignature() signature: UserSignature, @Param('churchId', ParseIntPipe) churchId: number) {
    return new OnchurchAuthTokensResponse(await this.impersonateUseCase.execute(signature.id, churchId));
  }

  @RestApiPost(OnchurchAuthTokensResponse, { path: '/handoffs/redeem', description: '온처치 로그인 연결 코드로 로그인' })
  async redeemHandoff(@Body() request: OnchurchRedeemHandoffRequest, @Headers('origin') origin: string | undefined) {
    const auth = await this.handoffUseCase.redeem({ code: request.code, verifier: request.verifier, origin });

    return new OnchurchAuthTokensResponse(auth);
  }

  @RestApiPost(OnchurchLogoutResponse, { path: '/logout', description: '온처치 로그아웃 (이 세션만)' })
  async logout(@Body() request: OnchurchLogoutRequest) {
    return new OnchurchLogoutResponse(await this.logoutUseCase.logout(request.refreshToken));
  }

  @RestApiPost(OnchurchPeerLogoutResponse, { path: '/logout/peer', description: '온처치 다른 도메인에 남은 같은 계정 로그아웃' })
  async logoutPeer(@Body() request: OnchurchPeerLogoutRequest) {
    return new OnchurchPeerLogoutResponse(await this.logoutUseCase.logoutPeer(request.ticket, request.refreshToken));
  }

  @RestApiPost(OnchurchAuthTokensResponse, { path: '/refresh', description: '온처치 토큰 재발급' })
  async refreshTokens(@Body() request: OnchurchRefreshTokensRequest) {
    const auth = await this.refreshTokensUseCase.execute(request.refreshToken);

    return new OnchurchAuthTokensResponse(auth);
  }
}
