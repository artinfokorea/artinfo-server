import { ApiProperty } from '@nestjs/swagger';
import { WorshipPptFailureRow, WorshipPptUsageRow } from '@/onchurch/worship-ppt/onchurch-worship-ppt-job.repository';
import { WorshipOrderExtraction } from '@/onchurch/worship-ppt/worship-order';

export class OnchurchWorshipOrderFileRequest {
  @ApiProperty({ type: 'string', format: 'binary', description: '주보 파일(PDF·JPG·PNG·WEBP)' })
  file: unknown;
}

export class OnchurchWorshipOrderItemDto {
  @ApiProperty() item: string;
  @ApiProperty({ type: String, nullable: true }) detail: string | null;
  @ApiProperty({ type: String, nullable: true }) leader: string | null;
}

export class OnchurchWorshipOrderServiceDto {
  @ApiProperty() name: string;
  @ApiProperty({ type: [OnchurchWorshipOrderItemDto] }) items: OnchurchWorshipOrderItemDto[];
}

export class OnchurchWorshipOrderResponse {
  @ApiProperty({ type: String, nullable: true }) churchName: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'YYYY-MM-DD' }) serviceDate: string | null;
  @ApiProperty({ type: [OnchurchWorshipOrderServiceDto] }) services: OnchurchWorshipOrderServiceDto[];
  @ApiProperty({ type: Number, nullable: true, description: '이번 달 남은 횟수. 무제한이면 null' }) remaining: number | null;

  constructor(r: WorshipOrderExtraction & { remaining: number | null }) {
    this.churchName = r.churchName;
    this.serviceDate = r.serviceDate;
    this.services = r.services;
    this.remaining = r.remaining;
  }
}

export class OnchurchWorshipPptUsageResponse {
  @ApiProperty({ description: '이번 달 사용 횟수' }) used: number;
  @ApiProperty({ type: Number, nullable: true, description: '교회별 월간 한도. 무제한이면 null' }) limit: number | null;
  @ApiProperty({ type: Number, nullable: true, description: '이번 달 남은 횟수. 무제한이면 null' }) remaining: number | null;
}

export class OnchurchWorshipPptChurchUsageDto {
  @ApiProperty() churchId: number;
  @ApiProperty({ type: String, nullable: true, description: '교회 이름. 지워진 교회면 null' }) churchName: string | null;
  @ApiProperty({ type: String, nullable: true }) slug: string | null;
  @ApiProperty({ description: '소유자가 테스트 계정인지 여부' }) isTest: boolean;
  @ApiProperty({ description: '이번 달(한국 시간) 주보를 올린 횟수 = PPT 작업 수' }) uploadsThisMonth: number;
  @ApiProperty({ description: '이번 달 PPT 를 만든 작업 수' }) doneThisMonth: number;
  @ApiProperty({ description: '이번 달 만들지 못한 작업 수' }) failedThisMonth: number;
  @ApiProperty({ description: '지금 만드는 중인 작업 수' }) working: number;
  @ApiProperty({ description: '이번 달 만든 PPT 파일 수(주보 하나에 예배가 여럿이면 여러 개)' }) filesThisMonth: number;
  @ApiProperty() uploadsTotal: number;
  @ApiProperty() doneTotal: number;
  @ApiProperty() failedTotal: number;
  @ApiProperty() filesTotal: number;
  @ApiProperty({ type: Date, description: '마지막 사용 시각' }) lastUsedAt: Date;
}

export class OnchurchWorshipPptFailureDto {
  @ApiProperty() jobId: number;
  @ApiProperty() churchId: number;
  @ApiProperty({ type: String, nullable: true }) churchName: string | null;
  @ApiProperty() bulletinName: string;
  @ApiProperty({ type: String, nullable: true, description: '교회에 보여 준 실패 이유' }) error: string | null;
  @ApiProperty({ type: Date }) createdAt: Date;
}

export class OnchurchWorshipPptChurchUsageListResponse {
  @ApiProperty({ type: [OnchurchWorshipPptChurchUsageDto] }) items: OnchurchWorshipPptChurchUsageDto[];
  @ApiProperty({ type: [OnchurchWorshipPptFailureDto], description: '최근 만들지 못한 작업' }) failures: OnchurchWorshipPptFailureDto[];

  constructor(r: { items: WorshipPptUsageRow[]; failures: WorshipPptFailureRow[] }) {
    this.items = r.items;
    this.failures = r.failures;
  }
}
