import { Header, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { RestApiController, RestApiGet, RestApiPost } from '@/common/decorator/rest-api';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { UploadFile, UserSignature } from '@/common/type/type';
import { USER_TYPE } from '@/user/entity/user.entity';
import { OnchurchExtractWorshipOrderUseCase } from '@/onchurch/worship-ppt/onchurch-extract-worship-order.usecase';
import {
  OnchurchWorshipOrderFileRequest,
  OnchurchWorshipOrderResponse,
  OnchurchWorshipPptUsageResponse,
} from '@/onchurch/worship-ppt/onchurch-worship-ppt.dto';

@RestApiController('/onchurch/worship-ppt', 'Onchurch Worship PPT')
export class OnchurchWorshipPptController {
  constructor(private readonly extractUseCase: OnchurchExtractWorshipOrderUseCase) {}

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(OnchurchWorshipPptUsageResponse, {
    path: '/usage',
    description: '교회별 월간 주보 분석 한도와 남은 횟수',
    auth: [USER_TYPE.CLIENT],
  })
  async usage(@AuthSignature() signature: UserSignature): Promise<OnchurchWorshipPptUsageResponse> {
    return this.extractUseCase.getUsage(signature.id);
  }

  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: OnchurchWorshipOrderFileRequest })
  @UseInterceptors(FilesInterceptor('file', 1, { limits: { fileSize: 20 * 1024 * 1024, files: 1 } }))
  @RestApiPost(OnchurchWorshipOrderResponse, {
    path: '/extract',
    description: '주보(PDF·이미지)에서 예배 순서 추출 (교회 관리자)',
    auth: [USER_TYPE.CLIENT],
  })
  async extract(@AuthSignature() signature: UserSignature, @UploadedFiles() files: UploadFile[]) {
    return new OnchurchWorshipOrderResponse(await this.extractUseCase.execute(signature.id, files?.[0]));
  }
}
