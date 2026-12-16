import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { OnchurchSendBulkAlimtalkUseCase } from '@/onchurch/master/application/usecase/onchurch-send-bulk-alimtalk.usecase';

const TEMPLATE_ROW = { id: 5, ownerId: 1, title: '입금 확인(1개월)', templateId: 'KA01TP_PAY_MONTH', createdAt: new Date() };
const LIVE = {
  templateId: 'KA01TP_PAY_MONTH',
  name: '입금확인-1개월',
  content: '#{교회명}의 이용료 입금이 확인되었습니다.\n· 이용기간: #{시작일} ~ #{종료일}',
  variables: ['#{교회명}', '#{시작일}', '#{종료일}'],
  status: 'APPROVED',
  channelId: 'KA01PF_CHANNEL',
};
const VARS = { '#{교회명}': '도양교회', '#{시작일}': '2026-12-16', '#{종료일}': '2027-01-15' };

function make(role = 'master') {
  const userRepository = { findOneOrThrowById: jest.fn().mockResolvedValue({ id: 1, name: '마스터', role }) };
  const templateRepository = { findById: jest.fn().mockResolvedValue(TEMPLATE_ROW) };
  const smsLogRepository = { create: jest.fn().mockResolvedValue(10) };
  const systemService = {
    getKakaoAlimtalkTemplate: jest.fn().mockResolvedValue(LIVE),
    sendAlimtalk: jest.fn().mockResolvedValue(undefined),
  };
  const useCase = new OnchurchSendBulkAlimtalkUseCase(userRepository as any, templateRepository as any, smsLogRepository as any, systemService as any);
  return { useCase, templateRepository, smsLogRepository, systemService };
}

describe('마스터 알림톡 대량 발송', () => {
  it('마스터가 아니면 보낼 수 없다', async () => {
    const { useCase } = make('admin');
    await expect(useCase.execute(1, { templateRowId: 5, variables: VARS, recipients: ['01012345678'] })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('저장된 템플릿이 없으면 404', async () => {
    const { useCase, templateRepository } = make();
    templateRepository.findById.mockResolvedValue(null);
    await expect(useCase.execute(1, { templateRowId: 99, variables: VARS, recipients: ['01012345678'] })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('검수 승인 전 템플릿은 보내지 않는다', async () => {
    const { useCase, systemService } = make();
    systemService.getKakaoAlimtalkTemplate.mockResolvedValue({ ...LIVE, status: 'INSPECTING' });
    await expect(useCase.execute(1, { templateRowId: 5, variables: VARS, recipients: ['01012345678'] })).rejects.toThrow(
      '카카오 검수 승인이 끝난 템플릿만 발송할 수 있습니다.',
    );
    expect(systemService.sendAlimtalk).not.toHaveBeenCalled();
  });

  it('비어 있는 변수가 있으면 어떤 변수인지 알려주고 보내지 않는다', async () => {
    const { useCase, systemService } = make();
    await expect(
      useCase.execute(1, { templateRowId: 5, variables: { '#{교회명}': '도양교회', '#{시작일}': ' ' }, recipients: ['01012345678'] }),
    ).rejects.toThrow('변수 값을 입력해주세요: #{시작일}, #{종료일}');
    expect(systemService.sendAlimtalk).not.toHaveBeenCalled();
  });

  it('번호를 정리해 보내고, 결과를 알림톡 발송 내역으로 남긴다', async () => {
    const { useCase, systemService, smsLogRepository } = make();
    systemService.sendAlimtalk.mockImplementation(async (to: string) => {
      if (to === '01099998888') throw new Error('CoolSMS 오류');
    });

    const result = await useCase.execute(1, {
      templateRowId: 5,
      variables: VARS,
      recipients: ['010-1234-5678', '01012345678', '010', '01099998888'],
    });

    const text = '도양교회의 이용료 입금이 확인되었습니다.\n· 이용기간: 2026-12-16 ~ 2027-01-15';
    expect(systemService.sendAlimtalk).toHaveBeenCalledTimes(2);
    expect(systemService.sendAlimtalk).toHaveBeenCalledWith('01012345678', 'KA01TP_PAY_MONTH', VARS, { pfId: 'KA01PF_CHANNEL', text, smsFallback: true });
    expect(result).toEqual({
      total: 3,
      sent: 1,
      failed: 1,
      excluded: 1,
      results: [
        { phone: '01012345678', status: 'sent', reason: null },
        { phone: '010', status: 'excluded', reason: '유효하지 않은 휴대폰 번호' },
        { phone: '01099998888', status: 'failed', reason: 'CoolSMS 오류' },
      ],
    });
    expect(smsLogRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'alimtalk', subject: '입금 확인(1개월)', content: text, total: 3, sent: 1, failed: 1, excluded: 1 }),
    );
  });

  it('템플릿에 없는 변수는 보내지 않는다', async () => {
    const { useCase, systemService } = make();
    await useCase.execute(1, { templateRowId: 5, variables: { ...VARS, '#{엉뚱}': 'x' }, recipients: ['01012345678'] });
    expect(systemService.sendAlimtalk.mock.calls[0][2]).toEqual(VARS);
  });
  describe('수신자별 변수(교회 목록에서 고른 번호마다 그 교회 이름)', () => {
    const COMMON = { '#{시작일}': '2026-12-16', '#{종료일}': '2027-01-15' };

    it('번호마다 자기 교회 이름으로 채워 보낸다. 키 번호의 하이픈은 무시한다', async () => {
      const { useCase, systemService, smsLogRepository } = make();
      await useCase.execute(1, {
        templateRowId: 5,
        variables: COMMON,
        recipientVariables: { '010-1111-2222': { '#{교회명}': '도양교회' }, '01033334444': { '#{교회명}': '성동교회' } },
        recipients: ['01011112222', '010-3333-4444'],
      });

      expect(systemService.sendAlimtalk).toHaveBeenNthCalledWith(
        1,
        '01011112222',
        'KA01TP_PAY_MONTH',
        { '#{교회명}': '도양교회', '#{시작일}': '2026-12-16', '#{종료일}': '2027-01-15' },
        { pfId: 'KA01PF_CHANNEL', text: '도양교회의 이용료 입금이 확인되었습니다.\n· 이용기간: 2026-12-16 ~ 2027-01-15', smsFallback: true },
      );
      expect(systemService.sendAlimtalk).toHaveBeenNthCalledWith(
        2,
        '01033334444',
        'KA01TP_PAY_MONTH',
        { '#{교회명}': '성동교회', '#{시작일}': '2026-12-16', '#{종료일}': '2027-01-15' },
        { pfId: 'KA01PF_CHANNEL', text: '성동교회의 이용료 입금이 확인되었습니다.\n· 이용기간: 2026-12-16 ~ 2027-01-15', smsFallback: true },
      );
      // 내역에는 번호마다 다른 자리를 변수 표기 그대로 남긴다
      expect(smsLogRepository.create.mock.calls[0][0].content).toBe('#{교회명}의 이용료 입금이 확인되었습니다.\n· 이용기간: 2026-12-16 ~ 2027-01-15');
    });

    it('수신자별 값이 공통 값보다 우선한다', async () => {
      const { useCase, systemService } = make();
      await useCase.execute(1, {
        templateRowId: 5,
        variables: VARS,
        recipientVariables: { '01011112222': { '#{교회명}': '성동교회' } },
        recipients: ['01011112222', '01033334444'],
      });
      expect(systemService.sendAlimtalk.mock.calls[0][2]['#{교회명}']).toBe('성동교회');
      expect(systemService.sendAlimtalk.mock.calls[1][2]['#{교회명}']).toBe('도양교회');
    });

    it('값이 없는 번호가 있으면 그 번호와 변수를 알려주고 아무에게도 보내지 않는다', async () => {
      const { useCase, systemService } = make();
      await expect(
        useCase.execute(1, {
          templateRowId: 5,
          variables: COMMON,
          recipientVariables: { '01011112222': { '#{교회명}': '도양교회' } },
          recipients: ['01011112222', '01033334444'],
        }),
      ).rejects.toThrow('변수 값이 없는 번호가 있습니다: 01033334444(#{교회명})');
      expect(systemService.sendAlimtalk).not.toHaveBeenCalled();
    });
  });
});
