import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { NotBlank } from '@/common/decorator/validator';

export class OnchurchLogoutRequest {
  @NotBlank()
  @ApiProperty({ type: String, required: true, description: '끝낼 로그인 세션의 refresh token' })
  refreshToken: string;
}

export class OnchurchPeerLogoutRequest extends OnchurchLogoutRequest {
  // 32바이트를 base64url 로 적은 값
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  @ApiProperty({ type: String, required: true, description: '먼저 로그아웃한 쪽에서 받은 확인값' })
  ticket: string;
}
