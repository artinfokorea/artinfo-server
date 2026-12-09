import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { PerformanceRepository } from '@/performance/repository/performance.repository';

/**
 * 스펙: 진행 중(종료일 ≥ 오늘 KST) 공연을 최근 N일 상세 조회수 순으로 id 만 돌려준다.
 * - 조회수 = 그 공연 상세(/performances/{id})를 본 (방문자 × 날짜) 수. 같은 날 여러 번 봐도 1, 관리자 브라우저는 제외
 * - 조회수가 같으면(0 포함) 종료일 이른 순, 그다음 id 순 — 조회 기록이 없는 공연도 채움 후보가 된다
 */
describe('PerformanceRepository.findPopularOngoingIds — SQL 문자열 (DB 없이 CI 에서 돈다)', () => {
  it('관리자 방문자를 빼고, 개수·기간·오늘 기준을 파라미터로 넘긴다', async () => {
    const query = jest.fn().mockResolvedValue([{ id: 7 }, { id: 3 }]);
    const repository = new PerformanceRepository({ createEntityManager: () => ({ query }) } as unknown as DataSource);
    const today = '2026-12-09';
    expect(await repository.findPopularOngoingIds(4, 30, today)).toEqual([7, 3]);
    const [sql, params] = query.mock.calls[0];
    expect(String(sql)).toContain(
      `visitor_id NOT IN (SELECT visitor_id FROM artinfo_visitor_daily_activity WHERE user_id IN (SELECT id FROM users WHERE type = 'ADMIN'))`,
    );
    expect(params).toEqual([4, 30, today]);
  });
});

/**
 * 실제 PostgreSQL 로 순서를 확인한다. ARTINFO_TEST_DB_URL 을 줄 때만 돈다 (CI 에서는 건너뜀).
 *   docker run -d --name artinfo-stats-pg -e POSTGRES_PASSWORD=test -p 55440:5432 postgres:16-alpine
 *   ARTINFO_TEST_DB_URL=postgres://postgres:test@localhost:55440/postgres npx jest performance-popular.repository
 * 주의: 테스트용 빈 DB 에만 쓸 것 — public 스키마를 지우고 다시 만든다.
 */
const DB_URL = process.env.ARTINFO_TEST_DB_URL;
const run = DB_URL ? describe : describe.skip;

run('PerformanceRepository.findPopularOngoingIds — 실제 DB', () => {
  let dataSource: DataSource;
  let repository: PerformanceRepository;
  const today = '2026-12-09';

  beforeAll(async () => {
    dataSource = new DataSource({ type: 'postgres', url: DB_URL, extra: { options: `-c timezone=UTC` } });
    await dataSource.initialize();
    await dataSource.query(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;`);
    await dataSource.query(readFileSync(join(__dirname, '../../activity/artinfo-visitor-daily-activity.ddl.sql'), 'utf8'));
    await dataSource.query(`CREATE TABLE users (id INT PRIMARY KEY, type VARCHAR(20) NOT NULL DEFAULT 'CLIENT')`);
    await dataSource.query(`INSERT INTO users (id, type) VALUES (1, 'CLIENT'), (9, 'ADMIN')`);
    await dataSource.query(`CREATE TABLE performances (id INT PRIMARY KEY, end_at TIMESTAMP NOT NULL)`);
    await dataSource.query(
      `INSERT INTO performances (id, end_at) VALUES
        (1, '2026-12-08 00:00'), -- 어제 끝남 — 제외 (조회수 가장 많아도)
        (2, '2026-12-31 00:00'),
        (3, '2026-12-20 00:00'),
        (4, '2026-12-09 00:00'), -- 오늘 끝남 — 포함
        (5, '2026-12-15 00:00'),
        (6, '2026-12-25 00:00')`,
    );
    const insert = (visitor: string, daysAgo: number, userId: number | null, paths: string[]) =>
      dataSource.query(
        `INSERT INTO artinfo_visitor_daily_activity (visitor_id, day, user_id, page_views, paths)
         VALUES ($1, (now() AT TIME ZONE 'Asia/Seoul')::date - $2::int, $3, $4, $5::jsonb)`,
        [visitor, daysAgo, userId, paths.length, JSON.stringify(paths)],
      );
    await insert('a', 0, null, ['/performances/1', '/performances/2', '/performances/2', '/performances/3']); // 2 를 같은 날 두 번 — 1회
    await insert('b', 0, null, ['/performances/1', '/performances/3']);
    await insert('a', 1, null, ['/performances/1', '/performances/3']);
    await insert('c', 2, null, ['/performances/1', '/performances/2?tab=info', '/performances/new']); // 쿼리스트링·숫자 아닌 경로는 상세가 아니다
    await insert('adm', 0, 9, ['/performances/6', '/performances/6']); // 관리자 — 제외
    await insert('adm', 1, null, ['/performances/6']); // 관리자 브라우저(로그아웃) — 제외
    await insert('d', 40, null, ['/performances/5', '/performances/5']); // 기간 밖 — 제외
    repository = new PerformanceRepository(dataSource);
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  it('진행 중 공연을 조회수 순(3:3회, 2:1회), 나머지는 종료일 순(4, 5, 6)으로 돌려준다', async () => {
    expect(await repository.findPopularOngoingIds(10, 30, today)).toEqual([3, 2, 4, 5, 6]);
  });

  it('개수만큼만 자른다', async () => {
    expect(await repository.findPopularOngoingIds(2, 30, today)).toEqual([3, 2]);
  });
});
