import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OnchurchLandingStatsUseCase } from '@/onchurch/landing-stats/onchurch-landing-stats.usecase';

/**
 * 랜딩 전환 분석
 * 기대:
 * - 기록: 로봇·형식이 틀린 요청·한 IP 의 과도한 요청은 저장하지 않는다. Redis 장애가 나도 기록은 계속된다
 * - 조회: 마스터가 아니면 403, 기간이 잘못되면 400
 */
const ID = '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile Instagram 300.0';

function build(opts: { role?: string; count?: number; redisDown?: boolean } = {}) {
  const userRepository = { findOneOrThrowById: jest.fn().mockResolvedValue({ id: 1, role: opts.role ?? 'master' }) };
  const repository = { save: jest.fn(), report: jest.fn().mockResolvedValue({ ok: true }) };
  const redis = {
    incr: opts.redisDown ? jest.fn().mockRejectedValue(new Error('down')) : jest.fn().mockResolvedValue(opts.count ?? 1),
    expire: jest.fn(),
  };
  const useCase = new OnchurchLandingStatsUseCase(
    userRepository as any,
    repository as any,
    { redisClient: redis } as any,
    { countRecipients: async () => 0 } as any,
  );
  return { useCase, repository };
}

describe('OnchurchLandingStatsUseCase', () => {
  it('방문 경로와 접속 환경을 붙여 저장한다', async () => {
    const { useCase, repository } = build();
    await useCase.track({ visitId: ID, source: { clickId: 'google', utmCampaign: '겨울' } }, UA, '1.1.1.1');
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({ visitId: ID }), '구글 광고', '인스타그램 앱');
  });

  it('로봇·잘못된 ID·과도한 요청은 저장하지 않는다', async () => {
    const a = build();
    await a.useCase.track({ visitId: ID }, 'Googlebot/2.1', '1.1.1.1');
    await a.useCase.track({ visitId: 'x' }, UA, '1.1.1.1');
    expect(a.repository.save).not.toHaveBeenCalled();
    const b = build({ count: 3001 });
    await b.useCase.track({ visitId: ID }, UA, '1.1.1.1');
    expect(b.repository.save).not.toHaveBeenCalled();
  });

  it('Redis 장애가 나도 저장한다', async () => {
    const { useCase, repository } = build({ redisDown: true });
    await useCase.track({ visitId: ID }, UA, '1.1.1.1');
    expect(repository.save).toHaveBeenCalledTimes(1);
  });

  it('마스터가 아니면 403, 기간이 잘못되면 400', async () => {
    const q = { from: '2026-11-01', to: '2026-11-30' };
    await expect(build({ role: 'owner' }).useCase.report(1, q)).rejects.toThrow(ForbiddenException);
    await expect(build().useCase.report(1, { from: '2026-11-30', to: '2026-11-01' })).rejects.toThrow(BadRequestException);
    const { useCase, repository } = build();
    await useCase.report(1, { ...q, channel: '구글 광고', environment: '' });
    expect(repository.report).toHaveBeenCalledWith({ ...q, channel: '구글 광고', environment: null, version: null });
  });
});
