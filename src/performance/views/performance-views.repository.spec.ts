import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { PerformanceViewsRepository } from '@/performance/views/performance-views.repository';

/**
 * 스펙: artinfo_performance_daily_views 에 (공연 × 날짜) 조회수를 저장한다.
 * - 조회수 = 그날 그 공연 상세(/performances/{id})를 본 방문자 수 (같은 날 여러 번 봐도 1), 관리자 브라우저 제외
 * - rollup(from, to) 는 그 범위를 지우고 다시 넣는다 — 몇 번 돌려도 같은 결과
 */
describe('PerformanceViewsRepository — SQL 문자열 (DB 없이 CI 에서 돈다)', () => {
  it('집계는 관리자 방문자를 빼고 범위를 파라미터로 넘긴다', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const manager = { query };
    const dataSource = { transaction: (fn: (m: typeof manager) => Promise<unknown>) => fn(manager) } as unknown as DataSource;
    await new PerformanceViewsRepository(dataSource).rollup('2026-12-07', '2026-12-08');
    const [deleteSql, deleteParams] = query.mock.calls[0];
    const [insertSql, insertParams] = query.mock.calls[1];
    expect(String(deleteSql)).toContain('DELETE FROM artinfo_performance_daily_views');
    expect(deleteParams).toEqual(['2026-12-07', '2026-12-08']);
    expect(String(insertSql)).toContain(
      `visitor_id NOT IN (SELECT visitor_id FROM artinfo_visitor_daily_activity WHERE user_id IN (SELECT id FROM users WHERE type = 'ADMIN'))`,
    );
    expect(insertParams).toEqual(['2026-12-07', '2026-12-08']);
  });
});

/**
 * 실제 PostgreSQL. ARTINFO_TEST_DB_URL 을 줄 때만 돈다 (CI 에서는 건너뜀).
 *   docker run -d --name artinfo-stats-pg -e POSTGRES_PASSWORD=test -p 55440:5432 postgres:16-alpine
 *   ARTINFO_TEST_DB_URL=postgres://postgres:test@localhost:55440/postgres npx jest performance-views.repository
 * 주의: 테스트용 빈 DB 에만 쓸 것 — public 스키마를 지우고 다시 만든다.
 */
const DB_URL = process.env.ARTINFO_TEST_DB_URL;
const run = DB_URL ? describe : describe.skip;

run('PerformanceViewsRepository — 실제 DB', () => {
  let dataSource: DataSource;
  let repository: PerformanceViewsRepository;
  const rows = () =>
    dataSource.query(`SELECT performance_id, to_char(day, 'YYYY-MM-DD') AS day, views FROM artinfo_performance_daily_views ORDER BY day, performance_id`);

  beforeAll(async () => {
    dataSource = new DataSource({ type: 'postgres', url: DB_URL, extra: { options: `-c timezone=UTC` } });
    await dataSource.initialize();
    await dataSource.query(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;`);
    await dataSource.query(readFileSync(join(__dirname, '../../activity/artinfo-visitor-daily-activity.ddl.sql'), 'utf8'));
    await dataSource.query(readFileSync(join(__dirname, 'artinfo-performance-daily-views.ddl.sql'), 'utf8'));
    await dataSource.query(`CREATE TABLE users (id INT PRIMARY KEY, type VARCHAR(20) NOT NULL DEFAULT 'CLIENT')`);
    await dataSource.query(`INSERT INTO users (id, type) VALUES (1, 'CLIENT'), (9, 'ADMIN')`);
    const insert = (visitor: string, day: string, userId: number | null, paths: string[]) =>
      dataSource.query(`INSERT INTO artinfo_visitor_daily_activity (visitor_id, day, user_id, page_views, paths) VALUES ($1, $2::date, $3, $4, $5::jsonb)`, [
        visitor,
        day,
        userId,
        paths.length,
        JSON.stringify(paths),
      ]);
    await insert('a', '2026-12-07', null, ['/performances/1', '/performances/2', '/performances/1']); // 1 을 두 번 — 1회
    await insert('b', '2026-12-07', 1, ['/', '/performances/1', '/performances/new', '/performances/2/edit']);
    await insert('a', '2026-12-08', null, ['/performances/2']);
    await insert('adm', '2026-12-08', 9, ['/performances/3']); // 관리자 — 제외
    await insert('adm', '2026-12-07', null, ['/performances/3']); // 관리자 브라우저(로그아웃) — 제외
    await insert('c', '2026-12-06', null, ['/performances/9']); // 범위 밖
    repository = new PerformanceViewsRepository(dataSource);
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  it('범위 안 (공연 × 날짜) 조회수를 저장하고, 다시 돌려도 같다', async () => {
    await repository.rollup('2026-12-07', '2026-12-08');
    await repository.rollup('2026-12-07', '2026-12-08');
    expect(await rows()).toEqual([
      { performance_id: 1, day: '2026-12-07', views: 2 },
      { performance_id: 2, day: '2026-12-07', views: 1 },
      { performance_id: 2, day: '2026-12-08', views: 1 },
    ]);
  });

  it('마지막 집계일과 방문 기록 첫날을 읽는다', async () => {
    expect(await repository.bounds()).toEqual({ lastRolledUp: '2026-12-08', firstActivity: '2026-12-06' });
  });
});
