import { Body, Param, ParseEnumPipe } from '@nestjs/common';
import { RestApiController, RestApiPost } from '@/common/decorator/rest-api';
import { OkResponse } from '@/common/response/ok.response';
import { Holy365AuthUseCase } from '@/holy365/auth/application/holy365-auth.usecase';
import { HOLY365_SNS_PROVIDER } from '@/holy365/auth/domain/service/holy365-oauth';
import {
  Holy365AppleLoginRequest,
  Holy365AuthorizeUrlRequest,
  Holy365AuthorizeUrlResponse,
  Holy365DevLoginRequest,
  Holy365PasswordLoginRequest,
  Holy365GoogleNativeLoginRequest,
  Holy365LoginResponse,
  Holy365RefreshRequest,
  Holy365SnsLoginRequest,
  Holy365TokensResponse,
} from '@/holy365/auth/presentation/dto/holy365-auth.dto';

@RestApiController('/holy365/auths', 'Holy365 Auth')
export class Holy365AuthController {
  constructor(private readonly authUseCase: Holy365AuthUseCase) {}

  @RestApiPost(Holy365AuthorizeUrlResponse, { path: '/sns/:provider/authorize-url', description: '소셜 로그인 화면 주소 (google · kakao · naver)' })
  async authorizeUrl(@Param('provider', new ParseEnumPipe(HOLY365_SNS_PROVIDER)) provider: HOLY365_SNS_PROVIDER, @Body() request: Holy365AuthorizeUrlRequest) {
    return new Holy365AuthorizeUrlResponse(this.authUseCase.authorizeUrl(provider, request.redirectUri, request.state));
  }

  @RestApiPost(Holy365LoginResponse, { path: '/sns', description: '소셜 로그인 — 콜백의 code 를 교환 (미가입 시 자동 가입)' })
  async snsLogin(@Body() request: Holy365SnsLoginRequest) {
    const { user, auth } = await this.authUseCase.snsLogin(request);

    return new Holy365LoginResponse(user, auth);
  }

  @RestApiPost(Holy365LoginResponse, { path: '/apple', description: 'iOS 앱 애플 로그인 — identityToken 검증 (미가입 시 자동 가입)' })
  async appleLogin(@Body() request: Holy365AppleLoginRequest) {
    const { user, auth } = await this.authUseCase.appleLogin(request);

    return new Holy365LoginResponse(user, auth);
  }

  @RestApiPost(Holy365LoginResponse, {
    path: '/google/native',
    description: 'iOS 앱 구글 로그인 — idToken 검증 (미가입 시 자동 가입, 웹 구글 계정과 같은 계정)',
  })
  async googleNativeLogin(@Body() request: Holy365GoogleNativeLoginRequest) {
    const { user, auth } = await this.authUseCase.googleNativeLogin(request);

    return new Holy365LoginResponse(user, auth);
  }

  @RestApiPost(Holy365LoginResponse, { path: '/login', description: '아이디 · 비밀번호 로그인 (같은 아이디로 5번 틀리면 15분 잠금)' })
  async passwordLogin(@Body() request: Holy365PasswordLoginRequest) {
    const { user, auth } = await this.authUseCase.passwordLogin(request);

    return new Holy365LoginResponse(user, auth);
  }

  @RestApiPost(Holy365LoginResponse, { path: '/dev', description: '로컬 개발용 로그인 (HOLY365_DEV_LOGIN=true 일 때만)' })
  async devLogin(@Body() request: Holy365DevLoginRequest) {
    const { user, auth } = await this.authUseCase.devLogin(request.locale);

    return new Holy365LoginResponse(user, auth);
  }

  @RestApiPost(Holy365TokensResponse, { path: '/refresh', description: '토큰 재발급' })
  async refresh(@Body() request: Holy365RefreshRequest) {
    return new Holy365TokensResponse(await this.authUseCase.refresh(request.refreshToken));
  }

  @RestApiPost(OkResponse, { path: '/logout', description: '로그아웃 (이 세션의 refresh token 폐기)' })
  async logout(@Body() request: Holy365RefreshRequest) {
    await this.authUseCase.logout(request.refreshToken);
  }
}
