import { ApiProperty } from '@nestjs/swagger';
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
