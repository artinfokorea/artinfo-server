import { ForbiddenException } from '@nestjs/common';
import { OnchurchWorshipPptUsageUseCase } from '@/onchurch/worship-ppt/onchurch-worship-ppt-usage.usecase';

/**
 * 예배 PPT 사용 현황
 * 기대:
 * - PPT 를 만들면 로그인한 관리자의 교회로 'worship-ppt' 기록을 남긴다 (주보 분석 한도와 별개)
 * - 관리하는 교회가 없으면 403, 기록하지 않는다
 * - 교회별 현황은 마스터만 본다
 */
const ROW = {
  churchId: 5,
  churchName: '참빛교회',
  slug: 'chambit',
  isTest: false,
  uploadsThisMonth: 3,
  doneThisMonth: 2,
  failedThisMonth: 1,
  working: 0,
  filesThisMonth: 3,
  uploadsTotal: 3,
  doneTotal: 2,
  failedTotal: 1,
  filesTotal: 3,
  lastUsedAt: new Date('2026-12-01T09:00:00Z'),
};

const FAILURE = { jobId: 9, churchId: 5, churchName: '참빛교회', bulletinName: '주보.pdf', error: '실패', createdAt: new Date('2026-12-01T09:00:00Z') };

function build(opts: { church?: { id: number } | null; role?: string } = {}) {
  const church = opts.church === undefined ? { id: 5 } : opts.church;
  const managerResolver = { resolveManagedChurch: jest.fn().mockResolvedValue(church) };
  const userRepository = { findOneOrThrowById: jest.fn().mockResolvedValue({ id: 1, role: opts.role ?? 'master' }) };
  const usage = { record: jest.fn().mockResolvedValue(undefined) };
  const jobs = { summarize: jest.fn().mockResolvedValue([ROW]), listRecentFailed: jest.fn().mockResolvedValue([FAILURE]) };
  const useCase = new OnchurchWorshipPptUsageUseCase(userRepository as any, managerResolver as any, usage as any, jobs as any);
  return { useCase, usage, jobs };
}

describe('OnchurchWorshipPptUsageUseCase', () => {
  it('PPT 를 만들면 관리하는 교회로 기록한다', async () => {
    const { useCase, usage } = build();
    await useCase.recordCreated(1);
    expect(usage.record).toHaveBeenCalledTimes(1);
    expect(usage.record).toHaveBeenCalledWith(5, 1, 'worship-ppt');
  });

  it('관리하는 교회가 없으면 403 이고 기록하지 않는다', async () => {
    const { useCase, usage } = build({ church: null });
    await expect(useCase.recordCreated(1)).rejects.toThrow(ForbiddenException);
    expect(usage.record).not.toHaveBeenCalled();
  });

  it('마스터에게 교회별 현황과 최근 실패를 준다', async () => {
    await expect(build().useCase.summarize(1)).resolves.toEqual({ items: [ROW], failures: [FAILURE] });
  });

  it('마스터가 아니면 403 이고 조회하지 않는다', async () => {
    const { useCase, jobs } = build({ role: 'owner' });
    await expect(useCase.summarize(1)).rejects.toThrow(ForbiddenException);
    expect(jobs.summarize).not.toHaveBeenCalled();
  });
});
