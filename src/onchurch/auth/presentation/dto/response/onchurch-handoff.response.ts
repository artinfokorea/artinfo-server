import { ApiProperty } from '@nestjs/swagger';

export class OnchurchHandoffResponse {
  @ApiProperty({ type: String, required: true, description: '일회용 코드 (60초)' })
  code: string;

  constructor(code: string) {
    this.code = code;
  }
}
