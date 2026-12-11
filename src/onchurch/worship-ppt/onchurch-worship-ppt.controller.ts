import { Body, Header, Param, ParseIntPipe, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiProperty } from '@nestjs/swagger';
import { RestApiController, RestApiGet, RestApiPost } from '@/common/decorator/rest-api';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { UploadFile, UserSignature } from '@/common/type/type';
import { USER_TYPE } from '@/user/entity/user.entity';
import { OnchurchExtractWorshipOrderUseCase } from '@/onchurch/worship-ppt/onchurch-extract-worship-order.usecase';
import { OnchurchWorshipPptJobUseCase, WorshipPptJobView } from '@/onchurch/worship-ppt/onchurch-worship-ppt-job.usecase';
import {
  OnchurchWorshipOrderFileRequest,
  OnchurchWorshipOrderResponse,
  OnchurchWorshipPptUsageResponse,
} from '@/onchurch/worship-ppt/onchurch-worship-ppt.dto';

class WorshipPptJobFileDto {
  @ApiProperty() name: string;
  @ApiProperty() slides: number;
}

class WorshipPptJobResponse {
  @ApiProperty() id: number;
  @ApiProperty({ enum: ['pending', 'processing', 'done', 'failed'] }) status: string;
  @ApiProperty() bulletinName: string;
  @ApiProperty() templateId: string;
  @ApiProperty({ type: [WorshipPptJobFileDto] }) files: WorshipPptJobFileDto[];
  @ApiProperty({ type: String, nullable: true }) error: string | null;
  @ApiProperty() createdAt: Date;
}

class WorshipPptJobListResponse {
  @ApiProperty({ type: [WorshipPptJobResponse] }) items: WorshipPptJobView[];
}

class WorshipPptJobDownloadResponse {
  @ApiProperty({ description: '5분 동안 쓸 수 있는 내려받기 주소' }) url: string;
  @ApiProperty() name: string;
}

class WorshipPptJobRequest {
  @ApiProperty({ type: 'string', format: 'binary', description: '주보 파일(PDF·JPG·PNG·WEBP)' }) file: unknown;
  @ApiProperty({ required: false }) templateId?: string;
  @ApiProperty({ required: false, description: '#rrggbb' }) main?: string;
  @ApiProperty({ required: false, description: '#rrggbb' }) point?: string;
}

class EmptyResponse {}

@RestApiController('/onchurch/worship-ppt', 'Onchurch Worship PPT')
export class OnchurchWorshipPptController {
  constructor(
    private readonly extractUseCase: OnchurchExtractWorshipOrderUseCase,
    private readonly jobUseCase: OnchurchWorshipPptJobUseCase,
  ) {}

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

  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: WorshipPptJobRequest })
  @UseInterceptors(FilesInterceptor('file', 1, { limits: { fileSize: 20 * 1024 * 1024, files: 1 } }))
  @RestApiPost(WorshipPptJobResponse, {
    path: '/jobs',
    description: '주보를 올려 서버에서 예배 PPT 만들기 시작 (교회 관리자). 화면을 닫아도 계속 만든다.',
    auth: [USER_TYPE.CLIENT],
  })
  async createJob(
    @AuthSignature() signature: UserSignature,
    @UploadedFiles() files: UploadFile[],
    @Body() body: { templateId?: string; main?: string; point?: string },
  ): Promise<WorshipPptJobView> {
    return this.jobUseCase.create(signature.id, files?.[0], body ?? {});
  }

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(WorshipPptJobListResponse, {
    path: '/jobs',
    description: '이 교회가 만든(만드는 중인) 예배 PPT 목록, 최근 30개 (교회 관리자)',
    auth: [USER_TYPE.CLIENT],
  })
  async listJobs(@AuthSignature() signature: UserSignature): Promise<{ items: WorshipPptJobView[] }> {
    return { items: await this.jobUseCase.list(signature.id) };
  }

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(WorshipPptJobDownloadResponse, {
    path: '/jobs/:id/files/:index',
    description: '만든 예배 PPT 내려받기 주소 (교회 관리자)',
    auth: [USER_TYPE.CLIENT],
  })
  async downloadJobFile(
    @AuthSignature() signature: UserSignature,
    @Param('id', ParseIntPipe) id: number,
    @Param('index', ParseIntPipe) index: number,
  ): Promise<{ url: string; name: string }> {
    return this.jobUseCase.downloadUrl(signature.id, id, index);
  }

  @RestApiPost(EmptyResponse, {
    path: '/jobs/:id/delete',
    description: '만든 예배 PPT 지우기 (교회 관리자)',
    auth: [USER_TYPE.CLIENT],
  })
  async deleteJob(@AuthSignature() signature: UserSignature, @Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.jobUseCase.delete(signature.id, id);
  }
}
