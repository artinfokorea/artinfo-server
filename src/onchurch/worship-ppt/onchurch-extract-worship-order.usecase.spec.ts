import { BadRequestException, ForbiddenException, HttpException } from '@nestjs/common';
import { OnchurchExtractWorshipOrderUseCase } from '@/onchurch/worship-ppt/onchurch-extract-worship-order.usecase';

/**
 * 주보 → 예배 순서 추출
 * 기대:
 * - 관리하는 교회가 없으면 403
 * - 교회 소유자가 테스트 계정이 아니면 403 (시험 기간)
 * - PDF·JPG·PNG·WEBP 가 아니거나 파일이 없으면 400
 * - 하루 20번을 이미 썼으면 429, GPT 는 부르지 않는다
 * - 성공하면 사용 기록을 남기고 남은 횟수를 함께 준다
 */
const EXTRACTION = { churchName: '참빛교회', serviceDate: '2026-11-29', services: [] };

function build(opts: { church?: { id: number; ownerId: number } | null; isTest?: boolean; used?: number } = {}) {
  const church = opts.church === undefined ? { id: 5, ownerId: 9 } : opts.church;
  const managerResolver = { resolveManagedChurch: jest.fn().mockResolvedValue(church) };
  const userRepository = { findOneOrThrowById: jest.fn().mockResolvedValue({ id: 9, isTest: opts.isTest ?? true }) };
  const usage = { countToday: jest.fn().mockResolvedValue(opts.used ?? 0), record: jest.fn().mockResolvedValue(undefined) };
  const gpt = { extract: jest.fn().mockResolvedValue(EXTRACTION) };
  const useCase = new OnchurchExtractWorshipOrderUseCase(userRepository as any, managerResolver as any, usage as any, gpt as any);
  return { useCase, userRepository, usage, gpt };
}

const pdf = { buffer: Buffer.from('%PDF-1.7'), originalname: '주보.pdf', mimetype: 'application/pdf', size: 8 };

describe('OnchurchExtractWorshipOrderUseCase', () => {
  it('관리하는 교회가 없으면 403', async () => {
    await expect(build({ church: null }).useCase.execute(1, pdf)).rejects.toThrow(ForbiddenException);
  });

  it('소유자가 테스트 계정이 아니면 403', async () => {
    const { useCase, userRepository, gpt } = build({ isTest: false });
    await expect(useCase.execute(1, pdf)).rejects.toThrow(ForbiddenException);
    expect(userRepository.findOneOrThrowById).toHaveBeenCalledWith(9);
    expect(gpt.extract).not.toHaveBeenCalled();
  });

  it('파일이 없거나 지원하지 않는 형식이면 400', async () => {
    const { useCase } = build();
    await expect(useCase.execute(1, undefined)).rejects.toThrow(BadRequestException);
    await expect(useCase.execute(1, { ...pdf, mimetype: 'application/x-hwp' })).rejects.toThrow(BadRequestException);
  });

  it('하루 20번을 넘기면 429', async () => {
    const { useCase, gpt, usage } = build({ used: 20 });
    const error = await useCase.execute(1, pdf).catch(e => e);
    expect(error).toBeInstanceOf(HttpException);
    expect(error.getStatus()).toBe(429);
    expect(gpt.extract).not.toHaveBeenCalled();
    expect(usage.record).not.toHaveBeenCalled();
  });

  it('성공하면 기록을 남기고 남은 횟수를 준다', async () => {
    const { useCase, gpt, usage } = build({ used: 3 });
    await expect(useCase.execute(1, pdf)).resolves.toEqual({ ...EXTRACTION, remaining: 16 });
    expect(gpt.extract).toHaveBeenCalledWith(pdf.buffer, 'application/pdf', '주보.pdf');
    expect(usage.record).toHaveBeenCalledWith(5, 1, 'worship-order');
  });
});
