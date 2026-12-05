import { Body, Headers, Query } from '@nestjs/common';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { RestApiController, RestApiGet, RestApiPost } from '@/common/decorator/rest-api';
import { OkResponse } from '@/common/response/ok.response';
import { UserSignature } from '@/common/type/type';
import { USER_TYPE } from '@/user/entity/user.entity';
import { OnchurchLandingStatsRequest, OnchurchLandingStatsResponse } from '@/onchurch/landing-stats/onchurch-landing-stats.dto';
import { OnchurchLandingStatsUseCase } from '@/onchurch/landing-stats/onchurch-landing-stats.usecase';
import { OnchurchSignupLinkUseCase } from '@/onchurch/landing-stats/onchurch-signup-link.usecase';

/** 랜딩·가입 화면이 보내는 익명 방문 기록 — 인증 없음. 값은 normalizeTrack 이 거른다 */
@RestApiController('/onchurch/landing', 'Onchurch Landing')
export class OnchurchLandingTrackController {
  constructor(
    private readonly useCase: OnchurchLandingStatsUseCase,
    private readonly signupLink: OnchurchSignupLinkUseCase,
  ) {}

  @RestApiPost(OkResponse, { path: '/track', description: '랜딩 방문 기록 (익명)' })
  async track(
    @Body() body: Record<string, unknown>,
    @Headers('user-agent') userAgent: string | undefined,
    @Headers('x-forwarded-for') forwardedFor: string | undefined,
  ): Promise<OkResponse> {
    await this.useCase.track(body, userAgent, forwardedFor);
    return new OkResponse();
  }

  @RestApiPost(OkResponse, { path: '/signup-link', description: '가입 링크를 문자로 보내기 (비회원, 하루 한도)' })
  async sendSignupLink(@Body() body: Record<string, unknown>, @Headers('x-forwarded-for') forwardedFor: string | undefined): Promise<OkResponse> {
    await this.signupLink.send(body?.phone, forwardedFor);
    return new OkResponse();
  }
}

/** 마스터 전용: 랜딩 전환 분석 */
@RestApiController('/onchurch/master/landing-stats', 'Onchurch Master')
export class OnchurchLandingStatsController {
  constructor(private readonly useCase: OnchurchLandingStatsUseCase) {}

  @RestApiGet(OnchurchLandingStatsResponse, { path: '/', description: '마스터 — 랜딩 전환 분석', auth: [USER_TYPE.CLIENT] })
  async report(@AuthSignature() signature: UserSignature, @Query() request: OnchurchLandingStatsRequest): Promise<OnchurchLandingStatsResponse> {
    return new OnchurchLandingStatsResponse(await this.useCase.report(signature.id, request));
  }
}
