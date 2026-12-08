import { AdminStatsService } from '@/admin/admin-stats.service';
import { AdminStatsRepository } from '@/admin/repository/admin-stats.repository';

describe('AdminStatsService.exploration', () => {
  // 한국 2026-12-08 오전
  const now = new Date('2026-12-08T01:00:00Z');
  const rows = [
    { date: '2026-12-04', section: 'competitions', visitors: 10, single_page: 7, multi_detail: 1, hopped: 0, details: 12 },
    { date: '2026-12-05', section: 'competitions', visitors: 10, single_page: 5, multi_detail: 3, hopped: 0, details: 14 },
    { date: '2026-12-07', section: 'competitions', visitors: 10, single_page: 3, multi_detail: 5, hopped: 4, details: 18 },
    { date: '2026-12-08', section: 'competitions', visitors: 10, single_page: 1, multi_detail: 7, hopped: 6, details: 22 },
  ];
  const repository = { exploration: jest.fn().mockResolvedValue(rows) } as unknown as AdminStatsRepository;
  const service = new AdminStatsService(repository);

  it('DB 는 90일을 읽고, 일별 추이는 days 만큼 자른다', async () => {
    const r = await service.exploration(7, undefined, now);
    expect(repository.exploration).toHaveBeenCalledWith(90);
    expect(r.days).toBe(7);
    expect(r.pivot).toBeNull();
    expect(r.sections.map(s => s.section)).toEqual(['competitions', 'performances']);
    expect(r.sections[0].daily.map(p => p.date)).toEqual(['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08']);
    expect(r.sections[0].before).toBeNull();
    expect(r.sections[0].after).toBeNull();
    expect(r.sections[0].total).toEqual({
      from: '2026-12-02',
      to: '2026-12-08',
      visitors: 40,
      singlePageRate: 40,
      multiDetailRate: 40,
      hopRate: 25,
      avgDetails: 1.65,
    });
  });

  it('변경일 12-07 이면 12-07~08 을 후, 12-05~06 을 전으로 비교한다', async () => {
    const r = await service.exploration(30, '2026-12-07', now);
    expect(r.pivot).toBe('2026-12-07');
    expect(r.sections[0].before).toEqual({
      from: '2026-12-05',
      to: '2026-12-06',
      visitors: 10,
      singlePageRate: 50,
      multiDetailRate: 30,
      hopRate: 0,
      avgDetails: 1.4,
    });
    expect(r.sections[0].after).toEqual({
      from: '2026-12-07',
      to: '2026-12-08',
      visitors: 20,
      singlePageRate: 20,
      multiDetailRate: 60,
      hopRate: 50,
      avgDetails: 2,
    });
    expect(r.sections[1].before?.visitors).toBe(0);
    expect(r.sections[1].after?.singlePageRate).toBeNull();
  });

  it('변경일이 미래면 비교하지 않는다', async () => {
    const r = await service.exploration(30, '2026-12-20', now);
    expect(r.pivot).toBeNull();
    expect(r.sections[0].before).toBeNull();
  });
});
