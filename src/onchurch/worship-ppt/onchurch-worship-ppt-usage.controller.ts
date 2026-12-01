import { Header } from '@nestjs/common';
import { RestApiController, RestApiGet, RestApiPost } from '@/common/decorator/rest-api';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { OkResponse } from '@/common/response/ok.response';
import { UserSignature } from '@/common/type/type';
import { USER_TYPE } from '@/user/entity/user.entity';
import { OnchurchWorshipPptUsageUseCase } from '@/onchurch/worship-ppt/onchurch-worship-ppt-usage.usecase';
import { OnchurchWorshipPptChurchUsageListResponse } from '@/onchurch/worship-ppt/onchurch-worship-ppt.dto';

@RestApiController('/onchurch', 'Onchurch Worship PPT')
export class OnchurchWorshipPptUsageController {
  constructor(private readonly useCase: OnchurchWorshipPptUsageUseCase) {}

  @RestApiPost(OkResponse, { path: '/worship-ppt/created', description: '예배 PPT 를 만든 횟수 기록 (교회 관리자)', auth: [USER_TYPE.CLIENT] })
  async created(@AuthSignature() signature: UserSignature) {
    await this.useCase.recordCreated(signature.id);
    return new OkResponse();
  }

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(OnchurchWorshipPptChurchUsageListResponse, {
    path: '/master/worship-ppt-usage',
    description: '마스터 - 교회별 예배 PPT 사용 횟수',
    auth: [USER_TYPE.CLIENT],
  })
  async summarize(@AuthSignature() signature: UserSignature) {
    return new OnchurchWorshipPptChurchUsageListResponse(await this.useCase.summarize(signature.id));
  }
}
