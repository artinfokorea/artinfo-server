import { Body, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { RestApiController, RestApiGet, RestApiPost } from '@/common/decorator/rest-api';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { UploadFile, UserSignature } from '@/common/type/type';
import { USER_TYPE } from '@/user/entity/user.entity';
import { OnchurchBibleStatusResponse, OnchurchBibleVersesRequest, OnchurchBibleVersesResponse } from '@/onchurch/worship-ppt/onchurch-bible.dto';
import { OnchurchBibleUseCase } from '@/onchurch/worship-ppt/onchurch-bible.usecase';
import { OnchurchWorshipOrderFileRequest } from '@/onchurch/worship-ppt/onchurch-worship-ppt.dto';

@RestApiController('/onchurch', 'Onchurch Worship PPT')
export class OnchurchBibleController {
  constructor(private readonly useCase: OnchurchBibleUseCase) {}

  @RestApiPost(OnchurchBibleVersesResponse, {
    path: '/worship-ppt/verses',
    description: '장절 범위의 성경 본문 (테스트 교회 관리자, 기관 검토용)',
    auth: [USER_TYPE.CLIENT],
  })
  async verses(@AuthSignature() signature: UserSignature, @Body() request: OnchurchBibleVersesRequest) {
    return new OnchurchBibleVersesResponse(await this.useCase.findVerses(signature.id, request.ranges));
  }

  @RestApiGet(OnchurchBibleStatusResponse, { path: '/master/bible', description: '마스터 - 성경 본문 등록 상태', auth: [USER_TYPE.CLIENT] })
  async status(@AuthSignature() signature: UserSignature) {
    return new OnchurchBibleStatusResponse(await this.useCase.status(signature.id));
  }

  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: OnchurchWorshipOrderFileRequest })
  @UseInterceptors(FilesInterceptor('file', 1, { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  @RestApiPost(OnchurchBibleStatusResponse, { path: '/master/bible', description: '마스터 - 성경 본문 등록(교체)', auth: [USER_TYPE.CLIENT] })
  async importFile(@AuthSignature() signature: UserSignature, @UploadedFiles() files: UploadFile[]) {
    return new OnchurchBibleStatusResponse(await this.useCase.importFile(signature.id, files?.[0]));
  }

  @RestApiPost(OnchurchBibleStatusResponse, { path: '/master/bible/delete', description: '마스터 - 성경 본문 전체 삭제', auth: [USER_TYPE.CLIENT] })
  async clear(@AuthSignature() signature: UserSignature) {
    return new OnchurchBibleStatusResponse(await this.useCase.clear(signature.id));
  }
}
