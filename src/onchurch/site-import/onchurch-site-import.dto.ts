import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsString, MaxLength } from 'class-validator';
import { INFO_FIELDS, InfoField } from '@/onchurch/site-import/site-import.types';

export class OnchurchSiteImportStartRequest {
  @IsString()
  @MaxLength(300)
  @ApiProperty({ description: '기존 홈페이지 주소', example: 'http://www.mychurch.or.kr' })
  sourceUrl: string;
}

export class OnchurchSiteImportApplyRequest {
  @IsArray()
  @ArrayMaxSize(INFO_FIELDS.length)
  @IsIn(INFO_FIELDS, { each: true })
  @ApiProperty({ enum: INFO_FIELDS, isArray: true, description: '옮길 기본 정보' })
  info: InfoField[];

  @IsArray()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  @MaxLength(10, { each: true })
  @ApiProperty({ type: [String], description: '옮길 글 id(결과의 posts[].id)' })
  postIds: string[];
}

export class OnchurchSiteImportJobResponse {
  @ApiProperty() id: number;
  @ApiProperty({ enum: ['extracting', 'extracted', 'applying', 'applied', 'failed'] }) status: string;
  @ApiProperty() sourceUrl: string;
  @ApiProperty({ type: String, nullable: true, description: '지금 하는 일' }) progress: string | null;
  @ApiProperty({ type: String, nullable: true }) error: string | null;
  @ApiProperty({ type: Object, nullable: true, description: '뽑은 내용(site-import.types.ts 의 SiteExtraction)' }) result: unknown;
  @ApiProperty({ type: [String], description: '예전에 이미 옮긴 글 id' }) importedPostIds: string[];
  @ApiProperty({ type: Object, nullable: true, description: '적용 결과(SiteApplyResult)' }) applied: unknown;
  @ApiProperty() createdAt: Date;
}

export class OnchurchSiteImportLatestResponse {
  @ApiProperty({ type: OnchurchSiteImportJobResponse, nullable: true, description: '가장 최근 작업. 없으면 null' }) job: OnchurchSiteImportJobResponse | null;
}
