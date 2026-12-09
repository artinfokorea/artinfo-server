import { In } from 'typeorm';
import { PerformanceService } from '@/performance/performance.service';
import { PerformanceRepository } from '@/performance/repository/performance.repository';
import { PerformanceAreaRepository } from '@/performance/repository/performance-area.repository';
import { UserRepository } from '@/user/repository/user.repository';

/**
 * 스펙: 인기 진행 중 공연 — 저장소가 고른 id 순서를 그대로 지켜 공연을 돌려준다 (최근 30일, 오늘 KST 날짜 기준).
 */
describe('PerformanceService.getPopularPerformances', () => {
  const findPopularOngoingIds = jest.fn();
  const findBy = jest.fn();
  const service = new PerformanceService(
    { findPopularOngoingIds, findBy } as unknown as PerformanceRepository,
    {} as PerformanceAreaRepository,
    {} as UserRepository,
  );

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-09T05:00:00Z')); // KST 14:00
    findPopularOngoingIds.mockReset();
    findBy.mockReset();
  });
  afterEach(() => jest.useRealTimers());

  it('id 순서대로 공연을 돌려준다', async () => {
    findPopularOngoingIds.mockResolvedValue([7, 3, 5]);
    findBy.mockResolvedValue([{ id: 3 }, { id: 5 }, { id: 7 }]);

    expect(await service.getPopularPerformances(4)).toEqual([{ id: 7 }, { id: 3 }, { id: 5 }]);
    expect(findPopularOngoingIds).toHaveBeenCalledWith(4, 30, '2026-12-09');
    expect(findBy).toHaveBeenCalledWith({ id: In([7, 3, 5]) });
  });

  it('KST 자정을 넘긴 새벽(UTC 전날)에는 KST 날짜로 오늘을 잡는다', async () => {
    jest.setSystemTime(new Date('2026-12-08T16:30:00Z')); // KST 12-09 01:30
    findPopularOngoingIds.mockResolvedValue([]);
    expect(await service.getPopularPerformances(4)).toEqual([]);
    expect(findPopularOngoingIds).toHaveBeenCalledWith(4, 30, '2026-12-09');
    expect(findBy).not.toHaveBeenCalled();
  });
});
