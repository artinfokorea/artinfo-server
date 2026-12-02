import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { LandingStatsReport } from '@/onchurch/landing-stats/onchurch-landing-stats.repository';

export class OnchurchLandingStatsRequest {
  @IsString()
  @ApiProperty({ type: String, description: '시작일 (YYYY-MM-DD, 한국 날짜)' })
  from: string;

  @IsString()
  @ApiProperty({ type: String, description: '종료일 (YYYY-MM-DD, 이 날 포함)' })
  to: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  @ApiProperty({ type: String, required: false, description: '방문 경로' })
  channel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  @ApiProperty({ type: String, required: false, description: '접속 환경' })
  environment?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  @ApiProperty({ type: String, required: false, description: '랜딩 버전' })
  version?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  @ApiProperty({ type: String, required: false, description: '가입 화면 버전' })
  signupVersion?: string;
}

export class OnchurchLandingStatsResponse {
  @ApiProperty({ type: Object, description: '랜딩 전환 분석 결과 (LandingStatsReport)' })
  report: LandingStatsReport;

  constructor(report: LandingStatsReport) {
    this.report = report;
  }
}
