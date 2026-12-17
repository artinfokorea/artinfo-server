import { ONCHURCH_ALIMTALK, ONCHURCH_KAKAO_PF_ID, renderAlimtalk, sendOnchurchVerificationAlimtalk } from '@/onchurch/alimtalk/onchurch-alimtalk';

// 알림톡은 카카오 승인 템플릿과 글자 하나까지 같아야 발송된다.
// 대체 문자도 같은 문구로 나가므로, 변수 치환 결과를 리터럴로 고정해 검증한다.
describe('온교회 알림톡 템플릿', () => {
  it('회원가입 템플릿 ID·채널 ID가 CoolSMS 승인값과 같다', () => {
    expect(ONCHURCH_KAKAO_PF_ID).toBe('KA01PF261215114020641DrWzaH9uF02');
    expect(ONCHURCH_ALIMTALK.SIGNUP.templateId).toBe('KA01TP261216081918315z4zorJ8NjGj');
  });

  it('회원가입 템플릿에 교회명·아이디·비밀번호를 채우면 승인 문구 그대로 나온다', () => {
    const text = renderAlimtalk(ONCHURCH_ALIMTALK.SIGNUP.content, {
      '#{교회명}': '은혜교회',
      '#{아이디}': 'grace',
      '#{비밀번호}': 'Ab3dEf7hJk',
    });
    expect(text).toBe(
      '온교회 가입 완료\n\n' +
        '은혜교회, 온교회에 가입해 주셔서 감사합니다.\n\n' +
        '▶ 로그인 정보\n' +
        '· 아이디: grace\n' +
        '· 비밀번호: Ab3dEf7hJk\n' +
        '로그인 후 마이페이지에서 비밀번호를 변경해 주세요.\n\n' +
        '가입일로부터 7일 동안 홈페이지 제작과 성도 관리 기능을 무료로 이용하실 수 있습니다.\n\n' +
        '관리자 페이지는 컴퓨터(PC)에서 이용하시면 더욱 편리하게 사용하실 수 있습니다.\n\n' +
        '해당 메시지는 온교회 회원가입을 완료하신 분께 발송되는 가입 안내 메시지입니다.',
    );
  });

  it('같은 변수가 여러 번 나와도 모두 치환한다', () => {
    expect(renderAlimtalk('#{a}-#{a}', { '#{a}': 'x' })).toBe('x-x');
  });

  it('인증번호 템플릿 ID가 CoolSMS 승인값과 같고, 번호를 채우면 승인 문구 그대로 나온다', () => {
    expect(ONCHURCH_ALIMTALK.VERIFICATION.templateId).toBe('KA01TP261216131131124kYCE442SQsI');
    expect(renderAlimtalk(ONCHURCH_ALIMTALK.VERIFICATION.content, { '#{인증번호}': '123456' })).toBe(
      '[온교회] 인증번호 안내\n\n인증번호는 [123456] 입니다.\n\n화면에 인증번호 6자리를 입력해 주세요.\n\n해당 메시지는 온교회에서 휴대폰 인증을 요청하신 고객님께 발송되는 인증번호 안내 메시지입니다.',
    );
  });

  describe('sendOnchurchVerificationAlimtalk', () => {
    const makeSender = () => ({ sendAlimtalk: jest.fn().mockResolvedValue(undefined), sendSMS: jest.fn().mockResolvedValue(undefined) });

    it('인증번호 템플릿으로 알림톡을 보내고, 대체 문자는 단문으로 둔다', async () => {
      const sender = makeSender();
      await sendOnchurchVerificationAlimtalk(sender, { phone: '01012345678', code: '654321' });
      expect(sender.sendAlimtalk).toHaveBeenCalledWith(
        '01012345678',
        'KA01TP261216131131124kYCE442SQsI',
        { '#{인증번호}': '654321' },
        {
          pfId: 'KA01PF261215114020641DrWzaH9uF02',
          text: '[온교회] 인증번호는 [654321] 입니다.',
          smsFallback: true,
        },
      );
      expect(sender.sendSMS).not.toHaveBeenCalled();
    });

    it('알림톡 요청이 실패하면 같은 단문을 문자로 보낸다', async () => {
      const sender = makeSender();
      sender.sendAlimtalk.mockRejectedValue(new Error('kakao down'));
      await sendOnchurchVerificationAlimtalk(sender, { phone: '01012345678', code: '654321' });
      expect(sender.sendSMS).toHaveBeenCalledWith('01012345678', '[온교회] 인증번호는 [654321] 입니다.', '[온교회] 인증번호');
    });

    it('문자까지 실패하면 에러를 던진다', async () => {
      const sender = makeSender();
      sender.sendAlimtalk.mockRejectedValue(new Error('kakao down'));
      sender.sendSMS.mockRejectedValue(new Error('sms down'));
      await expect(sendOnchurchVerificationAlimtalk(sender, { phone: '01012345678', code: '654321' })).rejects.toThrow('sms down');
    });
  });
});
