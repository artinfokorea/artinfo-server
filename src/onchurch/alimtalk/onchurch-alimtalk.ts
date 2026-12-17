// 온교회 카카오 알림톡 (CoolSMS 발송).
// 템플릿 문구는 카카오 승인본과 글자 하나까지 같아야 한다 — 바꾸려면 CoolSMS 에서 재검수 후 여기도 같이 고친다.
// content 는 알림톡이 실패해 문자로 대체 발송될 때 그대로 쓰인다.

// 온교회 카카오 채널(발신 프로필).
export const ONCHURCH_KAKAO_PF_ID = 'KA01PF261215114020641DrWzaH9uF02';

export const ONCHURCH_ALIMTALK = {
  // 회원가입 완료 (변수: #{교회명} #{아이디} #{비밀번호}), 버튼: 관리자 페이지
  SIGNUP: {
    templateId: 'KA01TP261216081918315z4zorJ8NjGj',
    smsSubject: '[온교회] 가입을 환영합니다',
    content:
      '온교회 가입 완료\n\n' +
      '#{교회명}, 온교회에 가입해 주셔서 감사합니다.\n\n' +
      '▶ 로그인 정보\n' +
      '· 아이디: #{아이디}\n' +
      '· 비밀번호: #{비밀번호}\n' +
      '로그인 후 마이페이지에서 비밀번호를 변경해 주세요.\n\n' +
      '가입일로부터 7일 동안 홈페이지 제작과 성도 관리 기능을 무료로 이용하실 수 있습니다.\n\n' +
      '관리자 페이지는 컴퓨터(PC)에서 이용하시면 더욱 편리하게 사용하실 수 있습니다.\n\n' +
      '해당 메시지는 온교회 회원가입을 완료하신 분께 발송되는 가입 안내 메시지입니다.',
  },
  // 휴대폰 인증번호 안내 (변수: #{인증번호}), 버튼 없음
  VERIFICATION: {
    templateId: 'KA01TP261216131131124kYCE442SQsI',
    content:
      '[온교회] 인증번호 안내\n\n' +
      '인증번호는 [#{인증번호}] 입니다.\n\n' +
      '화면에 인증번호 6자리를 입력해 주세요.\n\n' +
      '해당 메시지는 온교회에서 휴대폰 인증을 요청하신 고객님께 발송되는 인증번호 안내 메시지입니다.',
    // 카카오톡을 안 쓰는 번호 등으로 문자 대체될 때는 장문(LMS) 대신 짧은 단문으로 보낸다.
    smsText: '[온교회] 인증번호는 [#{인증번호}] 입니다.',
  },
} as const;

export type OnchurchAlimtalkVariables = Record<string, string>;

// 템플릿의 #{변수} 자리를 값으로 채운다. 키는 '#{교회명}' 처럼 CoolSMS 변수 표기 그대로 쓴다.
export function renderAlimtalk(content: string, variables: OnchurchAlimtalkVariables): string {
  return Object.entries(variables).reduce((text, [key, value]) => text.split(key).join(value), content);
}

type AlimtalkSender = {
  sendAlimtalk(
    to: string,
    templateId: string,
    variables: Record<string, string>,
    options?: { pfId?: string; text?: string; smsFallback?: boolean },
  ): Promise<void>;
  sendSMS(to: string, text: string, subject?: string): Promise<void>;
};

// 가입 안내 알림톡. 알림톡 요청 자체가 실패하면 같은 문구를 문자로 보낸다(둘 다 실패하면 에러를 던진다).
export async function sendOnchurchSignupAlimtalk(
  sender: AlimtalkSender,
  params: { phone: string; churchName: string; loginId: string; password: string },
): Promise<void> {
  const { templateId, content, smsSubject } = ONCHURCH_ALIMTALK.SIGNUP;
  const variables = { '#{교회명}': params.churchName, '#{아이디}': params.loginId, '#{비밀번호}': params.password };
  const text = renderAlimtalk(content, variables);
  try {
    await sender.sendAlimtalk(params.phone, templateId, variables, { pfId: ONCHURCH_KAKAO_PF_ID, text, smsFallback: true });
  } catch {
    await sender.sendSMS(params.phone, text, smsSubject);
  }
}

// 휴대폰 인증번호 알림톡. 카카오톡 미사용 등으로 알림톡이 안 가면 CoolSMS 가 단문으로 대체 발송하고,
// 알림톡 요청 자체가 실패하면 같은 단문을 직접 문자로 보낸다(둘 다 실패하면 에러를 던진다).
export async function sendOnchurchVerificationAlimtalk(sender: AlimtalkSender, params: { phone: string; code: string }): Promise<void> {
  const { templateId, smsText } = ONCHURCH_ALIMTALK.VERIFICATION;
  const variables = { '#{인증번호}': params.code };
  const text = renderAlimtalk(smsText, variables);
  try {
    await sender.sendAlimtalk(params.phone, templateId, variables, { pfId: ONCHURCH_KAKAO_PF_ID, text, smsFallback: true });
  } catch {
    await sender.sendSMS(params.phone, text, '[온교회] 인증번호');
  }
}
