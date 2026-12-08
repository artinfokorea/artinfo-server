/**
 * 상세 페이지 탐색 지표 — 콩쿠르·공연 상세를 본 방문(방문자 × 한국 날짜)이 다른 상세를 더 보고 나갔는지.
 * 원본은 artinfo_visitor_daily_activity.paths (2026-11-03 부터 쌓인 그날 동선).
 */
export const EXPLORATION_SECTIONS = ['competitions', 'performances'] as const;
export type ExplorationSection = (typeof EXPLORATION_SECTIONS)[number];

/** 저장소가 돌려주는 하루 × 섹션 집계 */
export interface ExplorationRow {
  date: string;
  section: string;
  /** 그 섹션 상세를 1개 이상 본 방문 */
  visitors: number;
  /** 그날 상세 한 페이지만 보고 나간 방문 */
  single_page: number;
  /** 같은 섹션 상세를 2개 이상 본 방문 */
  multi_detail: number;
  /** 상세에서 목록을 거치지 않고 바로 다른 상세로 넘어간 방문 (추천 카드 클릭의 대리 지표) */
  hopped: number;
  /** 본 상세 수 합 (방문마다 서로 다른 상세 수) */
  details: number;
}

export interface ExplorationPoint {
  date: string;
  visitors: number;
  singlePage: number;
  multiDetail: number;
  hopped: number;
  details: number;
}

export interface ExplorationSummary {
  from: string;
  to: string;
  visitors: number;
  /** 0~100, 소수 첫째 자리. 방문이 없으면 null */
  singlePageRate: number | null;
  multiDetailRate: number | null;
  hopRate: number | null;
  /** 방문당 본 상세 수 (소수 둘째 자리) */
  avgDetails: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function addDays(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / DAY_MS);
}

/** today(포함)까지 days 일치 섹션별 일별 시리즈. 없는 날은 0 */
export function buildExplorationSeries(rows: ExplorationRow[], days: number, today: string): Record<ExplorationSection, ExplorationPoint[]> {
  const result = {} as Record<ExplorationSection, ExplorationPoint[]>;
  const index = new Map<string, ExplorationPoint>();
  for (const section of EXPLORATION_SECTIONS) {
    result[section] = [];
    for (let i = days - 1; i >= 0; i--) {
      const point = { date: addDays(today, -i), visitors: 0, singlePage: 0, multiDetail: 0, hopped: 0, details: 0 };
      result[section].push(point);
      index.set(`${section}|${point.date}`, point);
    }
  }
  for (const row of rows) {
    const point = index.get(`${row.section}|${row.date}`);
    if (!point) continue;
    point.visitors = Number(row.visitors);
    point.singlePage = Number(row.single_page);
    point.multiDetail = Number(row.multi_detail);
    point.hopped = Number(row.hopped);
    point.details = Number(row.details);
  }
  return result;
}

const rate = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : null);

/** from~to(둘 다 포함) 구간 합계로 비율을 낸다 — 일별 비율의 평균이 아니라 방문 수 가중 */
export function summarizeExploration(points: ExplorationPoint[], from: string, to: string): ExplorationSummary {
  const inRange = points.filter(p => p.date >= from && p.date <= to);
  const sum = (key: keyof Omit<ExplorationPoint, 'date'>) => inRange.reduce((acc, p) => acc + p[key], 0);
  const visitors = sum('visitors');
  return {
    from,
    to,
    visitors,
    singlePageRate: rate(sum('singlePage'), visitors),
    multiDetailRate: rate(sum('multiDetail'), visitors),
    hopRate: rate(sum('hopped'), visitors),
    avgDetails: visitors ? Math.round((sum('details') / visitors) * 100) / 100 : null,
  };
}

/**
 * 변경 전·후 비교 구간. pivot(변경일, 포함)부터 today 까지를 '후', 바로 앞 같은 길이를 '전' 으로 잡는다.
 * pivot 이 없거나 today 이후거나 형식이 틀리면 비교하지 않는다(null).
 */
export function comparisonWindows(pivot: string | undefined, today: string): { before: [string, string]; after: [string, string] } | null {
  if (!pivot || !/^\d{4}-\d{2}-\d{2}$/.test(pivot) || pivot > today) return null;
  const length = daysBetween(pivot, today) + 1;
  return { before: [addDays(pivot, -length), addDays(pivot, -1)], after: [pivot, today] };
}
