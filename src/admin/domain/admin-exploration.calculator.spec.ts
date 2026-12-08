import { buildExplorationSeries, comparisonWindows, summarizeExploration } from '@/admin/domain/admin-exploration.calculator';

describe('buildExplorationSeries', () => {
  it('섹션마다 today 까지 days 일치를 만들고 없는 날은 0, 숫자 문자열도 숫자로 바꾼다', () => {
    const series = buildExplorationSeries(
      [
        { date: '2026-12-07', section: 'competitions', visitors: 10, single_page: 6, multi_detail: 2, hopped: 1, details: 13 },
        { date: '2026-12-08', section: 'performances', visitors: '4' as unknown as number, single_page: 3, multi_detail: 0, hopped: 0, details: 4 },
        { date: '2026-11-01', section: 'competitions', visitors: 99, single_page: 0, multi_detail: 0, hopped: 0, details: 0 },
        { date: '2026-12-08', section: 'jobs', visitors: 99, single_page: 0, multi_detail: 0, hopped: 0, details: 0 },
      ],
      3,
      '2026-12-08',
    );
    expect(series.competitions.map(p => p.date)).toEqual(['2026-12-06', '2026-12-07', '2026-12-08']);
    expect(series.competitions[0]).toEqual({ date: '2026-12-06', visitors: 0, singlePage: 0, multiDetail: 0, hopped: 0, details: 0 });
    expect(series.competitions[1]).toEqual({ date: '2026-12-07', visitors: 10, singlePage: 6, multiDetail: 2, hopped: 1, details: 13 });
    expect(series.performances[2]).toEqual({ date: '2026-12-08', visitors: 4, singlePage: 3, multiDetail: 0, hopped: 0, details: 4 });
  });

  it('월말을 넘어가는 날짜도 이어진다', () => {
    const series = buildExplorationSeries([], 3, '2026-12-01');
    expect(series.performances.map(p => p.date)).toEqual(['2026-11-29', '2026-11-30', '2026-12-01']);
  });
});

describe('summarizeExploration', () => {
  const points = [
    { date: '2026-12-01', visitors: 10, singlePage: 6, multiDetail: 2, hopped: 0, details: 13 },
    { date: '2026-12-02', visitors: 30, singlePage: 12, multiDetail: 9, hopped: 6, details: 45 },
    { date: '2026-12-03', visitors: 100, singlePage: 0, multiDetail: 100, hopped: 100, details: 300 },
  ];

  it('구간 합계로 방문 수 가중 비율을 낸다 (일별 비율 평균이 아니다)', () => {
    expect(summarizeExploration(points, '2026-12-01', '2026-12-02')).toEqual({
      from: '2026-12-01',
      to: '2026-12-02',
      visitors: 40,
      singlePageRate: 45, // 18 / 40
      multiDetailRate: 27.5, // 11 / 40
      hopRate: 15, // 6 / 40
      avgDetails: 1.45, // 58 / 40
    });
  });

  it('방문이 없는 구간은 비율을 null 로 둔다', () => {
    expect(summarizeExploration(points, '2026-11-01', '2026-11-30')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      visitors: 0,
      singlePageRate: null,
      multiDetailRate: null,
      hopRate: null,
      avgDetails: null,
    });
  });

  it('비율은 소수 첫째 자리, 평균 상세 수는 둘째 자리에서 반올림', () => {
    const s = summarizeExploration([{ date: '2026-12-01', visitors: 3, singlePage: 1, multiDetail: 2, hopped: 1, details: 4 }], '2026-12-01', '2026-12-01');
    expect(s.singlePageRate).toBe(33.3);
    expect(s.multiDetailRate).toBe(66.7);
    expect(s.avgDetails).toBe(1.33);
  });
});

describe('comparisonWindows', () => {
  it('변경일부터 오늘까지가 후, 바로 앞 같은 길이가 전', () => {
    expect(comparisonWindows('2026-12-05', '2026-12-08')).toEqual({
      before: ['2026-12-01', '2026-12-04'],
      after: ['2026-12-05', '2026-12-08'],
    });
  });

  it('변경일이 오늘이면 하루씩 비교한다', () => {
    expect(comparisonWindows('2026-12-08', '2026-12-08')).toEqual({
      before: ['2026-12-07', '2026-12-07'],
      after: ['2026-12-08', '2026-12-08'],
    });
  });

  it('변경일이 없거나, 미래거나, 형식이 틀리면 비교하지 않는다', () => {
    expect(comparisonWindows(undefined, '2026-12-08')).toBeNull();
    expect(comparisonWindows('2026-12-09', '2026-12-08')).toBeNull();
    expect(comparisonWindows('2026/12/01', '2026-12-08')).toBeNull();
  });
});
