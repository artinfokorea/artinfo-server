import { pendingRollupRange, yesterdayInKst } from '@/performance/views/performance-views.policy';

/**
 * 스펙: 일별 공연 조회수 집계 범위
 * - 집계한 적 없으면 방문 기록 첫날부터 어제까지 (배포 후 첫 실행이 과거를 채운다)
 * - 집계한 적 있으면 마지막 집계일 하루 전부터 어제까지 — 자정 직후 늦게 온 기록·마지막 날을 다시 센다
 * - 방문 기록이 없거나 시작일이 어제보다 뒤면 할 일 없음 (오늘은 아직 끝나지 않아 세지 않는다)
 */
describe('pendingRollupRange', () => {
  it('집계한 적 없으면 방문 기록 첫날부터 어제까지', () => {
    expect(pendingRollupRange(null, '2026-11-03', '2026-12-08')).toEqual({ from: '2026-11-03', to: '2026-12-08' });
  });

  it('집계한 적 있으면 마지막 집계일 하루 전부터 어제까지', () => {
    expect(pendingRollupRange('2026-12-07', '2026-11-03', '2026-12-08')).toEqual({ from: '2026-12-06', to: '2026-12-08' });
  });

  it('달이 바뀌는 날짜도 하루 전을 잡는다', () => {
    expect(pendingRollupRange('2026-12-01', '2026-11-03', '2026-12-08')).toEqual({ from: '2026-11-30', to: '2026-12-08' });
  });

  it('방문 기록이 없으면 null', () => {
    expect(pendingRollupRange(null, null, '2026-12-08')).toBeNull();
  });

  it('방문 기록이 오늘부터면(어제보다 뒤) null', () => {
    expect(pendingRollupRange(null, '2026-12-09', '2026-12-08')).toBeNull();
  });
});

describe('yesterdayInKst', () => {
  it('KST 기준 어제 — UTC 로는 전날 밤이어도 KST 날짜로 계산한다', () => {
    expect(yesterdayInKst(new Date('2026-12-09T05:00:00Z'))).toBe('2026-12-08'); // KST 12-09 14:00
    expect(yesterdayInKst(new Date('2026-12-08T16:30:00Z'))).toBe('2026-12-08'); // KST 12-09 01:30
    expect(yesterdayInKst(new Date('2026-12-08T14:30:00Z'))).toBe('2026-12-07'); // KST 12-08 23:30
  });
});
