import { ApiProperty } from '@nestjs/swagger';
import { IsIn, Matches, MaxLength } from 'class-validator';
import { NotBlank } from '@/common/decorator/validator';
import { ONCHURCH_HANDOFF_TARGETS, OnchurchHandoffTarget } from '@/onchurch/auth/application/usecase/onchurch-handoff.usecase';

// 32바이트를 base64url 로 적은 값
const TOKEN_43 = /^[A-Za-z0-9_-]{43}$/;

export class OnchurchIssueHandoffRequest {
  @NotBlank()
  @MaxLength(120)
  @ApiProperty({ type: String, required: true, description: '교회 slug' })
  churchSlug: string;

  @IsIn(ONCHURCH_HANDOFF_TARGETS)
  @ApiProperty({ enum: ONCHURCH_HANDOFF_TARGETS, required: true, description: '도착할 곳 (church: 교회 자체 도메인, admin: 관리자 페이지)' })
  target: OnchurchHandoffTarget;

  @Matches(TOKEN_43)
  @ApiProperty({ type: String, required: true, description: '도착 사이트가 만든 비밀값의 SHA-256 (base64url)' })
  challenge: string;

  @NotBlank()
  @ApiProperty({ type: String, required: true, description: '현재 로그인 세션의 refresh token' })
  refreshToken: string;
}

export class OnchurchRedeemHandoffRequest {
  @Matches(TOKEN_43)
  @ApiProperty({ type: String, required: true, description: '일회용 코드' })
  code: string;

  @Matches(TOKEN_43)
  @ApiProperty({ type: String, required: true, description: '도착 사이트가 만든 비밀값' })
  verifier: string;
}
