import { ApiProperty } from '@nestjs/swagger';

export class OnchurchLogoutResponse {
  @ApiProperty({ type: String, required: true, nullable: true, description: '다른 도메인도 로그아웃할 때 쓰는 확인값 (60초, 1회용)' })
  ticket: string | null;

  constructor(ticket: string | null) {
    this.ticket = ticket;
  }
}

export class OnchurchPeerLogoutResponse {
  @ApiProperty({ type: Boolean, required: true, description: '같은 계정이라 로그아웃했으면 true' })
  loggedOut: boolean;

  constructor(loggedOut: boolean) {
    this.loggedOut = loggedOut;
  }
}
