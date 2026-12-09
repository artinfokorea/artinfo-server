const DAY_MS = 24 * 60 * 60 * 1000;

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** KST 기준 어제 (YYYY-MM-DD) — 오늘은 아직 끝나지 않아 집계하지 않는다 */
export function yesterdayInKst(now: Date = new Date()): string {
  return addDays(new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10), -1);
}

/**
 * 다시 집계할 날짜 범위. 집계한 적 없으면 방문 기록 첫날부터, 있으면 마지막 집계일 하루 전부터(늦게 온 기록을 다시 센다) 어제까지.
 * 할 일이 없으면 null
 */
export function pendingRollupRange(lastRolledUp: string | null, firstActivity: string | null, yesterday: string): { from: string; to: string } | null {
  if (!firstActivity) return null;
  const from = lastRolledUp ? addDays(lastRolledUp, -1) : firstActivity;
  return from <= yesterday ? { from, to: yesterday } : null;
}
