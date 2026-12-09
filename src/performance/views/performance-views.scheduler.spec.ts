import { PerformanceViewsScheduler } from '@/performance/views/performance-views.scheduler';
import { PerformanceViewsRepository } from '@/performance/views/performance-views.repository';
import { SchedulerLockService } from '@/common/scheduler/scheduler-lock.service';

/**
 * 스펙: 매시간 락을 잡은 인스턴스가 밀린 범위(마지막 집계일 하루 전 ~ 어제 KST)를 집계한다. 할 일이 없으면 집계하지 않는다.
 */
describe('PerformanceViewsScheduler', () => {
  const bounds = jest.fn();
  const rollup = jest.fn();
  const runExclusive = jest.fn(async (_name: string, _ttl: number, task: () => Promise<void>) => {
    await task();
    return true;
  });
  const scheduler = new PerformanceViewsScheduler(
    { bounds, rollup } as unknown as PerformanceViewsRepository,
    { runExclusive } as unknown as SchedulerLockService,
  );

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-09T05:10:00Z')); // KST 12-09 14:10
    bounds.mockReset();
    rollup.mockReset();
    runExclusive.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it('처음이면 방문 기록 첫날부터 어제까지 집계한다', async () => {
    bounds.mockResolvedValue({ lastRolledUp: null, firstActivity: '2026-11-03' });
    await scheduler.handleHourlyRollup();
    expect(runExclusive).toHaveBeenCalledWith('performanceViewsRollup', 55 * 60 * 1000, expect.any(Function));
    expect(rollup).toHaveBeenCalledWith('2026-11-03', '2026-12-08');
  });

  it('이미 어제까지 집계했으면 마지막 이틀만 다시 센다', async () => {
    bounds.mockResolvedValue({ lastRolledUp: '2026-12-08', firstActivity: '2026-11-03' });
    await scheduler.handleHourlyRollup();
    expect(rollup).toHaveBeenCalledWith('2026-12-07', '2026-12-08');
  });

  it('방문 기록이 없으면 집계하지 않는다', async () => {
    bounds.mockResolvedValue({ lastRolledUp: null, firstActivity: null });
    await scheduler.handleHourlyRollup();
    expect(rollup).not.toHaveBeenCalled();
  });

  it('집계가 실패해도 예외를 올리지 않는다', async () => {
    bounds.mockResolvedValue({ lastRolledUp: null, firstActivity: '2026-11-03' });
    rollup.mockRejectedValue(new Error('db down'));
    await expect(scheduler.handleHourlyRollup()).resolves.toBeUndefined();
  });
});
