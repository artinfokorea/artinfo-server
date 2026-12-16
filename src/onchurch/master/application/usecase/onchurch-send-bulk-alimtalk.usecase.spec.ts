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
});
