import { BadRequestException, ForbiddenException, HttpException } from '@nestjs/common';
import { OnchurchExtractWorshipOrderUseCase } from '@/onchurch/worship-ppt/onchurch-extract-worship-order.usecase';

/**
 * 주보 → 예배 순서 추출
 * 기대:
 * - 관리하는 교회가 없으면 403
 * - PDF·JPG·PNG·WEBP 가 아니거나 파일이 없으면 400
 * - 일반 교회는 월 10회, 테스트 교회는 무제한
 * - 성공하면 사용 기록을 남기고 남은 횟수를 함께 준다
 */
const EXTRACTION = { churchName: '참빛교회', serviceDate: '2026-11-29', services: [] };

function build(opts: { church?: { id: number; ownerId: number } | null; isTest?: boolean; used?: number } = {}) {
  const church = opts.church === undefined ? { id: 5, ownerId: 9 } : opts.church;
  const managerResolver = { resolveManagedChurch: jest.fn().mockResolvedValue(church) };
  const userRepository = { findOneOrThrowById: jest.fn().mockResolvedValue({ id: 9, isTest: opts.isTest ?? false }) };
  const usage = {
    countThisMonth: jest.fn().mockResolvedValue(opts.used ?? 0),
    reserveThisMonth: jest.fn().mockResolvedValue((opts.used ?? 0) >= 10 ? null : 9 - (opts.used ?? 0)),
    record: jest.fn().mockResolvedValue(undefined),
  };
  const gpt = { extract: jest.fn().mockResolvedValue(EXTRACTION) };
  const useCase = new OnchurchExtractWorshipOrderUseCase(userRepository as any, managerResolver as any, usage as any, gpt as any);
  return { useCase, userRepository, usage, gpt };
}

const pdf = { buffer: Buffer.from('%PDF-1.7'), originalname: '주보.pdf', mimetype: 'application/pdf', size: 8 };

describe('OnchurchExtractWorshipOrderUseCase', () => {
  it('관리하는 교회가 없으면 403', async () => {
    await expect(build({ church: null }).useCase.execute(1, pdf)).rejects.toThrow(ForbiddenException);
  });

  it('파일이 없거나 지원하지 않는 형식이면 400', async () => {
    const { useCase } = build();
    await expect(useCase.execute(1, undefined)).rejects.toThrow(BadRequestException);
    await expect(useCase.execute(1, { ...pdf, mimetype: 'application/x-hwp' })).rejects.toThrow(BadRequestException);
  });

  it('월 10번을 사용하면 429', async () => {
    const { useCase, gpt, usage } = build({ used: 10 });
    const error = await useCase.execute(1, pdf).catch(e => e);
    expect(error).toBeInstanceOf(HttpException);
    expect(error.getStatus()).toBe(429);
    expect(gpt.extract).not.toHaveBeenCalled();
    expect(usage.record).not.toHaveBeenCalled();
  });

  it('성공하면 기록을 남기고 남은 횟수를 준다', async () => {
    const { useCase, gpt, usage } = build({ used: 3 });
    await expect(useCase.execute(1, pdf)).resolves.toEqual({ ...EXTRACTION, remaining: 6 });
    expect(gpt.extract).toHaveBeenCalledWith(pdf.buffer, 'application/pdf', '주보.pdf');
    expect(usage.reserveThisMonth).toHaveBeenCalledWith(5, 1, 'worship-order', 10);
  });

  it('테스트 교회는 월 한도를 적용하지 않고 분석 기록을 남긴다', async () => {
    const { useCase, gpt, usage } = build({ isTest: true, used: 100 });
    await expect(useCase.execute(1, pdf)).resolves.toEqual({ ...EXTRACTION, remaining: null });
    expect(usage.reserveThisMonth).not.toHaveBeenCalled();
    expect(usage.record).toHaveBeenCalledWith(5, 1, 'worship-order');
    expect(gpt.extract).toHaveBeenCalledTimes(1);
  });

  it('10번째 사용을 허용하고 남은 횟수는 0을 반환한다', async () => {
    const { useCase } = build({ used: 9 });
    await expect(useCase.execute(1, pdf)).resolves.toEqual({ ...EXTRACTION, remaining: 0 });
  });

  it('일반 교회와 테스트 교회의 사용량 표시를 반환한다', async () => {
    await expect(build({ used: 8 }).useCase.getUsage(1)).resolves.toEqual({ limit: 10, remaining: 2, used: 8 });
    await expect(build({ isTest: true, used: 17 }).useCase.getUsage(1)).resolves.toEqual({ limit: null, remaining: null, used: 17 });
    await expect(build({ church: null }).useCase.getUsage(1)).rejects.toThrow(ForbiddenException);
  });
});
