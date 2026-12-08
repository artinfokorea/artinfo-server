import { PerformanceService } from '@/performance/performance.service';
import { PerformanceRepository } from '@/performance/repository/performance.repository';
import { PerformanceAreaRepository } from '@/performance/repository/performance-area.repository';
import { UserRepository } from '@/user/repository/user.repository';
import { Performance } from '@/performance/performance.entity';
import { PerformanceNotFound } from '@/performance/performance.exception';

const perf = (over: Record<string, unknown>) =>
  ({ id: 0, title: '', cast: '', host: '', category: 'CLASSIC', startAt: new Date('2026-12-20T00:00:00Z'), area: null, ...over }) as unknown as Performance;

describe('PerformanceService.getRelatedPerformances', () => {
  const source = perf({
    id: 1,
    title: '클래식 온: 피아노 포핸즈 [대구]',
    cast: '장남부, 권주희',
    host: '대구광역시청',
    startAt: new Date('2026-12-08T00:00:00Z'),
    area: { id: 10, province: { id: 3 } },
  });
  const findOne = jest.fn();
  const findRelatedCandidates = jest.fn();
  const service = new PerformanceService(
    { findOne, findRelatedCandidates } as unknown as PerformanceRepository,
    {} as PerformanceAreaRepository,
    {} as UserRepository,
  );

  beforeEach(() => {
    findOne.mockReset();
    findRelatedCandidates.mockReset();
  });

  it('출연자 이름·시리즈 원문·장르 키워드로 후보를 찾고, 점수 순으로 size 개를 이유와 함께 돌려준다', async () => {
    findOne.mockResolvedValue(source);
    findRelatedCandidates.mockResolvedValue([
      perf({ id: 2, title: '대구 송년음악회', area: { id: 99, province: { id: 3 } } }),
      perf({ id: 3, title: '권주희 독주회', cast: '권주희' }),
      perf({ id: 3, title: '권주희 독주회', cast: '권주희' }), // 여러 신호에 걸려 중복으로 온 후보
      perf({ id: 4, title: '겨울 실내악', area: { id: 10, province: { id: 3 } } }),
    ]);

    const picks = await service.getRelatedPerformances(1, 2);

    expect(findOne).toHaveBeenCalledWith({ relations: ['area', 'area.province'], where: { id: 1 } });
    expect(findRelatedCandidates).toHaveBeenCalledWith(source, { castNames: ['장남부', '권주희'], keywords: ['클래식 온', '피아노'] });
    expect(picks.map(p => [p.candidate.id, p.reason])).toEqual([
      [3, 'CAST'],
      [4, 'VENUE'],
    ]);
  });

  it('공연이 없으면 PerformanceNotFound', async () => {
    findOne.mockResolvedValue(null);
    await expect(service.getRelatedPerformances(404, 4)).rejects.toBeInstanceOf(PerformanceNotFound);
  });
});
