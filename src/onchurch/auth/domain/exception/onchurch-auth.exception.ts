import { HttpException, HttpStatus } from '@nestjs/common';

export class OnchurchUserIdAlreadyExist extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-001',
        message: '이미 사용 중인 아이디입니다.',
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class OnchurchPhoneNotVerified extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-002',
        message: '휴대폰 인증이 완료되지 않았습니다.',
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class OnchurchInvalidVerificationCode extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-003',
        message: '인증번호가 일치하지 않습니다.',
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class OnchurchInvalidCredentials extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-004',
        message: '아이디 또는 비밀번호가 올바르지 않습니다.',
      },
      HttpStatus.UNAUTHORIZED,
    );
  }
}

export class OnchurchInvalidAccessToken extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-005',
        message: '접근 토큰이 올바르지 않습니다.',
      },
      HttpStatus.UNAUTHORIZED,
    );
  }
}

export class OnchurchFailedToRenewToken extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-006',
        message: '토큰 갱신에 실패했습니다.',
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class OnchurchAuthNotFound extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-007',
        message: '로그인 정보가 존재하지 않습니다.',
      },
      HttpStatus.NOT_FOUND,
    );
  }
}

export class OnchurchNotChurchMember extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-008',
        message: '이 교회의 계정이 아닙니다. 해당 교회에서 가입한 계정으로 로그인해주세요.',
      },
      HttpStatus.FORBIDDEN,
    );
  }
}

export class OnchurchLoginIdNotFoundByPhone extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-009',
        message: '해당 연락처로 가입된 아이디가 없습니다.',
      },
      HttpStatus.NOT_FOUND,
    );
  }
}

export class OnchurchAccountNotMatched extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-010',
        message: '아이디와 연락처가 일치하는 계정을 찾을 수 없습니다.',
      },
      HttpStatus.NOT_FOUND,
    );
  }
}

export class OnchurchNotAdmin extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-011',
        message: '관리자 계정으로만 로그인할 수 있습니다.',
      },
      HttpStatus.FORBIDDEN,
    );
  }
}

export class OnchurchNoChurch extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-012',
        message: '소속된 교회가 없는 계정입니다. 교회를 선택해 가입한 계정으로 로그인해주세요.',
      },
      HttpStatus.FORBIDDEN,
    );
  }
}

export class OnchurchWithdrawNotAllowed extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-013',
        message: '교회를 운영 중인 계정은 바로 탈퇴할 수 없습니다. 카카오톡 채널로 문의해주세요.',
      },
      HttpStatus.CONFLICT,
    );
  }
}

export class OnchurchSessionExpired extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-016',
        message: '로그인이 만료되었습니다. 다시 로그인해주세요.',
      },
      HttpStatus.UNAUTHORIZED,
    );
  }
}

export class OnchurchHandoffNotAllowed extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-014',
        message: '로그인을 이어갈 수 없습니다. 다시 로그인해주세요.',
      },
      HttpStatus.FORBIDDEN,
    );
  }
}

export class OnchurchHandoffInvalid extends HttpException {
  constructor() {
    super(
      {
        code: 'ONCHURCH-AUTH-015',
        message: '로그인 연결이 만료되었습니다. 다시 로그인해주세요.',
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}
