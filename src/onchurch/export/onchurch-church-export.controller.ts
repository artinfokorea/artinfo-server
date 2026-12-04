import { Query, Res } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Response } from 'express';
import { RestApiController, RestApiGet, RestApiPost } from '@/common/decorator/rest-api';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { OkResponse } from '@/common/response/ok.response';
import { UserSignature } from '@/common/type/type';
import { USER_TYPE } from '@/user/entity/user.entity';
import { OnchurchChurchExportService } from '@/onchurch/export/onchurch-church-export.service';

export class OnchurchExportTicketResponse {
  @ApiProperty({ description: '5분 동안 쓸 수 있는 내려받기 티켓 — /onchurch/export/download?ticket= 에 붙인다' })
  ticket: string;

  constructor(ticket: string) {
    this.ticket = ticket;
  }
}

@RestApiController('/onchurch/export', 'Onchurch Export')
export class OnchurchChurchExportController {
  constructor(private readonly service: OnchurchChurchExportService) {}

  @RestApiPost(OnchurchExportTicketResponse, { path: '/ticket', description: '교회 자료 내려받기 티켓 발급 (교회 대표)', auth: [USER_TYPE.CLIENT] })
  async ticket(@AuthSignature() signature: UserSignature) {
    return new OnchurchExportTicketResponse(await this.service.issueTicket(signature.id));
  }

  // 브라우저가 링크로 바로 받으므로 로그인 헤더 대신 서명된 티켓으로 확인한다.
  @RestApiGet(OkResponse, { path: '/download', description: '교회 자료 전체(표 CSV + 첨부 파일) ZIP' })
  async download(@Query('ticket') ticket: string, @Res() res: Response): Promise<void> {
    await this.service.stream(ticket, res);
  }
}
