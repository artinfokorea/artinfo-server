import { HttpException, HttpStatus } from '@nestjs/common';

export class OnchurchExportForbidden extends HttpException {
  constructor() {
    super({ code: 'ONCHURCH-EXPORT-001', message: '교회 자료는 교회 대표 계정으로만 내려받을 수 있습니다.' }, HttpStatus.FORBIDDEN);
  }
}

export class OnchurchExportTicketInvalid extends HttpException {
  constructor() {
    super({ code: 'ONCHURCH-EXPORT-002', message: '내려받기 링크가 만료되었습니다. 관리자 화면에서 다시 눌러주세요.' }, HttpStatus.UNAUTHORIZED);
  }
}
