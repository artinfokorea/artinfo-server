import { Header, Param, ParseIntPipe } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { RestApiController, RestApiGet, RestApiPost } from '@/common/decorator/rest-api';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { OkResponse } from '@/common/response/ok.response';
import { UserSignature } from '@/common/type/type';
import { USER_TYPE } from '@/user/entity/user.entity';
import { OnchurchWorshipPptUsageUseCase } from '@/onchurch/worship-ppt/onchurch-worship-ppt-usage.usecase';
import { MasterWorshipPptJobView, OnchurchWorshipPptJobUseCase } from '@/onchurch/worship-ppt/onchurch-worship-ppt-job.usecase';
import { OnchurchWorshipPptChurchUsageListResponse } from '@/onchurch/worship-ppt/onchurch-worship-ppt.dto';

class MasterWorshipPptJobFileDto {
  @ApiProperty() name: string;
  @ApiProperty() slides: number;
  @ApiProperty() editable: boolean;
}

class MasterWorshipPptJobDto {
  @ApiProperty() id: number;
  @ApiProperty({ enum: ['pending', 'processing', 'done', 'failed'] }) status: string;
  @ApiProperty() bulletinName: string;
  @ApiProperty() templateId: string;
  @ApiProperty({ type: [MasterWorshipPptJobFileDto] }) files: MasterWorshipPptJobFileDto[];
  @ApiProperty({ type: String, nullable: true }) error: string | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ description: '교회가 목록에서 지웠는지(지웠으면 파일을 받을 수 없다)' }) deleted: boolean;
  @ApiProperty({ description: '주보 원본을 받을 수 있는지' }) hasBulletin: boolean;
}

class MasterWorshipPptJobListResponse {
  @ApiProperty({ type: [MasterWorshipPptJobDto] }) items: MasterWorshipPptJobView[];
}

class MasterWorshipPptDownloadResponse {
  @ApiProperty({ description: '5분 동안 쓸 수 있는 내려받기 주소' }) url: string;
  @ApiProperty() name: string;
}

@RestApiController('/onchurch', 'Onchurch Worship PPT')
export class OnchurchWorshipPptUsageController {
  constructor(
    private readonly useCase: OnchurchWorshipPptUsageUseCase,
    private readonly jobUseCase: OnchurchWorshipPptJobUseCase,
  ) {}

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

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(MasterWorshipPptJobListResponse, {
    path: '/master/worship-ppt-usage/churches/:churchId/jobs',
    description: '마스터 - 한 교회가 만든 예배 PPT 목록(최근 100개, 교회가 지운 것 포함)',
    auth: [USER_TYPE.CLIENT],
  })
  async listChurchJobs(@AuthSignature() signature: UserSignature, @Param('churchId', ParseIntPipe) churchId: number) {
    return { items: await this.jobUseCase.masterList(signature.id, churchId) };
  }

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(MasterWorshipPptDownloadResponse, {
    path: '/master/worship-ppt-jobs/:id/files/:index',
    description: '마스터 - 교회가 만든 예배 PPT 내려받기 주소',
    auth: [USER_TYPE.CLIENT],
  })
  async downloadJobFile(@AuthSignature() signature: UserSignature, @Param('id', ParseIntPipe) id: number, @Param('index', ParseIntPipe) index: number) {
    return this.jobUseCase.masterDownloadUrl(signature.id, id, index);
  }

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(MasterWorshipPptDownloadResponse, {
    path: '/master/worship-ppt-jobs/:id/bulletin',
    description: '마스터 - 교회가 올린 주보 원본 내려받기 주소',
    auth: [USER_TYPE.CLIENT],
  })
  async downloadBulletin(@AuthSignature() signature: UserSignature, @Param('id', ParseIntPipe) id: number) {
    return this.jobUseCase.masterBulletinUrl(signature.id, id);
  }
}
