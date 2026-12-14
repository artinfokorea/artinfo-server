import { Body, Header, Param, ParseIntPipe } from '@nestjs/common';
import { RestApiController, RestApiGet, RestApiPost } from '@/common/decorator/rest-api';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { UserSignature } from '@/common/type/type';
import { USER_TYPE } from '@/user/entity/user.entity';
import { OnchurchSiteImportUseCase, SiteImportJobView } from '@/onchurch/site-import/onchurch-site-import.usecase';
import {
  OnchurchSiteImportApplyRequest,
  OnchurchSiteImportJobResponse,
  OnchurchSiteImportLatestResponse,
  OnchurchSiteImportStartRequest,
} from '@/onchurch/site-import/onchurch-site-import.dto';

// 교회 대표(마스터): 기존 홈페이지 내용을 뽑아 확인한 뒤 고른 것만 온교회에 넣는다.
@RestApiController('/onchurch/site-import', 'Onchurch Site Import')
export class OnchurchSiteImportController {
  constructor(private readonly useCase: OnchurchSiteImportUseCase) {}

  @RestApiPost(OnchurchSiteImportJobResponse, { path: '/jobs', description: '기존 홈페이지 내용 뽑기 시작(하루 5번)', auth: [USER_TYPE.CLIENT] })
  async start(@AuthSignature() signature: UserSignature, @Body() request: OnchurchSiteImportStartRequest): Promise<SiteImportJobView> {
    return this.useCase.start(signature.id, request.sourceUrl);
  }

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(OnchurchSiteImportLatestResponse, { path: '/jobs/latest', description: '가장 최근 가져오기 작업(진행 상황·뽑은 내용)', auth: [USER_TYPE.CLIENT] })
  async latest(@AuthSignature() signature: UserSignature): Promise<{ job: SiteImportJobView | null }> {
    return { job: await this.useCase.latest(signature.id) };
  }

  @RestApiPost(OnchurchSiteImportJobResponse, { path: '/jobs/:id/apply', description: '고른 내용을 온교회에 넣기 시작', auth: [USER_TYPE.CLIENT] })
  async apply(
    @AuthSignature() signature: UserSignature,
    @Param('id', ParseIntPipe) id: number,
    @Body() request: OnchurchSiteImportApplyRequest,
  ): Promise<SiteImportJobView> {
    return this.useCase.apply(signature.id, id, { info: request.info, postIds: request.postIds });
  }
}
