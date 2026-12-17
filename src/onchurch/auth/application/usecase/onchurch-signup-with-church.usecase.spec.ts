import { OnchurchSignupWithChurchUseCase } from '@/onchurch/auth/application/usecase/onchurch-signup-with-church.usecase';
import { OnchurchSignupWithChurchCommand } from '@/onchurch/auth/application/command/onchurch-signup-with-church.command';

// 랜딩 통합 가입: 계정을 만든 뒤 교회·담임목사·예배·공개 중 하나라도 실패하면
// 방금 만든 계정과 교회 데이터를 모두 지워야 한다. 그래야 같은 서브도메인으로 다시 가입할 수 있다.
// 휴대폰 인증 표시도 남겨 두어 다시 인증하지 않고 바로 재시도할 수 있어야 한다.

const NEW_USER_ID = 77;

function makeCommand(): OnchurchSignupWithChurchCommand {
  return new OnchurchSignupWithChurchCommand({
    slug: 'grace',
    churchName: '은혜교회',
    phone: '01012345678',
    churchPhone: '02-123-4567',
    email: 'a@b.kr',
    address: '서울',
    pastorName: '홍길동',
    worshipName: '주일예배',
    worshipTime: '오전 11시',
    referralCode: null,
  });
}

function makeUseCase(failAt?: 'church' | 'pastor' | 'worship' | 'publish') {
  const fail = (step: string) => (failAt === step ? jest.fn().mockRejectedValue(new Error(`${step} 실패`)) : jest.fn().mockResolvedValue(undefined));
  const userRepository = {
    existsByLoginId: jest.fn().mockResolvedValue(false),
    create: jest.fn().mockResolvedValue(NEW_USER_ID),
    findOneOrThrowById: jest.fn().mockResolvedValue({ id: NEW_USER_ID, loginId: 'grace', phone: '01012345678' }),
    purgeFailedSignup: jest.fn().mockResolvedValue(undefined),
  };
  const authRepository = { create: jest.fn().mockResolvedValue({ accessToken: 'a' }) };
  const redisRepository = { getByKey: jest.fn().mockResolvedValue('1'), delete: jest.fn().mockResolvedValue(undefined) };
  const systemService = { sendSMS: jest.fn().mockResolvedValue(undefined), sendAlimtalk: jest.fn().mockResolvedValue(undefined) };
  const upsertChurch = { execute: fail('church') };
  const publish = { execute: fail('publish') };
  const pastor = { execute: fail('pastor') };
  const worship = { execute: fail('worship') };
  const referral = { execute: jest.fn() };
  const churchRepository = { updateSiteTemplate: jest.fn().mockResolvedValue(undefined), updateSiteDesign: jest.fn().mockResolvedValue(undefined) };
  const useCase = new OnchurchSignupWithChurchUseCase(
    userRepository as any,
    authRepository as any,
    redisRepository as any,
    systemService as any,
    upsertChurch as any,
    publish as any,
    pastor as any,
    worship as any,
    referral as any,
    churchRepository as any,
  );
  return { useCase, userRepository, redisRepository, systemService, churchRepository };
}

describe('OnchurchSignupWithChurchUseCase — 중간 실패 시 정리', () => {
  it.each(['church', 'pastor', 'worship', 'publish'] as const)('%s 단계가 실패하면 만든 계정을 지우고 에러를 그대로 던진다', async step => {
    const { useCase, userRepository, systemService } = makeUseCase(step);
    await expect(useCase.execute(makeCommand())).rejects.toThrow(`${step} 실패`);
    expect(userRepository.purgeFailedSignup).toHaveBeenCalledWith(NEW_USER_ID);
    expect(systemService.sendSMS).not.toHaveBeenCalled();
    expect(systemService.sendAlimtalk).not.toHaveBeenCalled();
  });

  it('실패하면 휴대폰 인증 표시를 지우지 않는다 (다시 인증 없이 재시도)', async () => {
    const { useCase, redisRepository } = makeUseCase('church');
    await expect(useCase.execute(makeCommand())).rejects.toThrow();
    expect(redisRepository.delete).not.toHaveBeenCalled();
  });

  it('성공하면 계정을 지우지 않고 휴대폰 인증 표시를 지운다', async () => {
    const { useCase, userRepository, redisRepository } = makeUseCase();
    await useCase.execute(makeCommand());
    expect(userRepository.purgeFailedSignup).not.toHaveBeenCalled();
    expect(redisRepository.delete).toHaveBeenCalledWith('onchurch:verified:01012345678');
  });

  it('성공하면 추천 디자인 조합(모던 템플릿 + 섹션 디자인)으로 시작한다', async () => {
    const { useCase, churchRepository } = makeUseCase();
    await useCase.execute(makeCommand());
    expect(churchRepository.updateSiteTemplate).toHaveBeenCalledWith(NEW_USER_ID, 'modern');
    expect(churchRepository.updateSiteDesign).toHaveBeenCalledWith(
      NEW_USER_ID,
      expect.objectContaining({ sections: expect.objectContaining({ quick: 'image-card', sermons: 'magazine' }) }),
    );
  });

  it('추천 디자인 저장이 실패해도 가입은 성공한다', async () => {
    const { useCase, userRepository, churchRepository } = makeUseCase();
    churchRepository.updateSiteDesign.mockRejectedValue(new Error('디자인 실패'));
    await expect(useCase.execute(makeCommand())).resolves.toBeDefined();
    expect(userRepository.purgeFailedSignup).not.toHaveBeenCalled();
  });

  it('정리마저 실패해도 원래 에러를 던진다', async () => {
    const { useCase, userRepository } = makeUseCase('pastor');
    userRepository.purgeFailedSignup.mockRejectedValue(new Error('정리 실패'));
    await expect(useCase.execute(makeCommand())).rejects.toThrow('pastor 실패');
  });
});

describe('OnchurchSignupWithChurchUseCase — 가입 안내 알림톡', () => {
  it('가입이 끝나면 문자 대신 회원가입 알림톡을 교회명·아이디·임시비밀번호로 보낸다', async () => {
    const { useCase, systemService } = makeUseCase();
    await useCase.execute(makeCommand());

    expect(systemService.sendSMS).not.toHaveBeenCalled();
    expect(systemService.sendAlimtalk).toHaveBeenCalledTimes(1);
    const [to, templateId, variables, options] = systemService.sendAlimtalk.mock.calls[0];
    expect(to).toBe('01012345678');
    expect(templateId).toBe('KA01TP261216081918315z4zorJ8NjGj');
    expect(variables['#{교회명}']).toBe('은혜교회');
    expect(variables['#{아이디}']).toBe('grace');
    expect(variables['#{비밀번호}']).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(options.pfId).toBe('KA01PF261215114020641DrWzaH9uF02');
    expect(options.smsFallback).toBe(true);
    expect(options.text).toContain('은혜교회, 온교회에 가입해 주셔서 감사합니다.');
    expect(options.text).toContain(`· 비밀번호: ${variables['#{비밀번호}']}`);
  });

  it('알림톡 요청이 실패하면 같은 문구를 문자로 보낸다', async () => {
    const { useCase, systemService } = makeUseCase();
    systemService.sendAlimtalk.mockRejectedValue(new Error('알림톡 실패'));
    await expect(useCase.execute(makeCommand())).resolves.toBeDefined();

    expect(systemService.sendSMS).toHaveBeenCalledTimes(1);
    const [to, text, subject] = systemService.sendSMS.mock.calls[0];
    expect(to).toBe('01012345678');
    expect(text).toContain('은혜교회, 온교회에 가입해 주셔서 감사합니다.');
    expect(subject).toBe('[온교회] 가입을 환영합니다');
  });

  it('알림톡과 대체 문자가 모두 실패해도 가입은 성공한다', async () => {
    const { useCase, systemService } = makeUseCase();
    systemService.sendAlimtalk.mockRejectedValue(new Error('알림톡 실패'));
    systemService.sendSMS.mockRejectedValue(new Error('문자 실패'));
    await expect(useCase.execute(makeCommand())).resolves.toBeDefined();
  });
});
