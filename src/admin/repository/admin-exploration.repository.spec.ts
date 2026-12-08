import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { AdminStatsRepository } from '@/admin/repository/admin-stats.repository';

describe('AdminStatsRepository.exploration — SQL 문자열 (DB 없이 CI 에서 돈다)', () => {
  it('관리자로 로그인한 적 있는 방문자를 빼고, 기간을 파라미터로 넘긴다', async () => {
    const query = jest.fn().mockResolvedValue([]);
    await new AdminStatsRepository({ query } as unknown as DataSource).exploration(30);
    const [sql, params] = query.mock.calls[0];
    expect(String(sql)).toContain(
      `visitor_id NOT IN (SELECT visitor_id FROM artinfo_visitor_daily_activity WHERE user_id IN (SELECT id FROM users WHERE type = 'ADMIN'))`,
    );
    expect(params).toEqual([30]);
  });
});

/**
 * 실제 PostgreSQL 로 집계 값을 확인한다. ARTINFO_TEST_DB_URL 을 줄 때만 돈다 (CI 에서는 건너뜀).
 *   docker run -d --name artinfo-stats-pg -e POSTGRES_PASSWORD=test -p 55440:5432 postgres:16-alpine
 *   ARTINFO_TEST_DB_URL=postgres://postgres:test@localhost:55440/postgres npx jest admin-exploration.repository
 * 주의: 테스트용 빈 DB 에만 쓸 것 — public 스키마를 지우고 다시 만든다.
 */
const DB_URL = process.env.ARTINFO_TEST_DB_URL;
const run = DB_URL ? describe : describe.skip;

run('AdminStatsRepository.exploration — 실제 DB', () => {
  let dataSource: DataSource;
  let repository: AdminStatsRepository;
  let today: string;
  let yesterday: string;

  beforeAll(async () => {
    dataSource = new DataSource({ type: 'postgres', url: DB_URL, extra: { options: `-c timezone=UTC` } });
    await dataSource.initialize();
    await dataSource.query(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;`);
    await dataSource.query(readFileSync(join(__dirname, '../../activity/artinfo-visitor-daily-activity.ddl.sql'), 'utf8'));
    await dataSource.query(`CREATE TABLE users (id INT PRIMARY KEY, type VARCHAR(20) NOT NULL DEFAULT 'CLIENT')`);
    await dataSource.query(`INSERT INTO users (id, type) VALUES (1, 'CLIENT'), (9, 'ADMIN')`);
    const insert = (visitor: string, daysAgo: number, userId: number | null, paths: string[]) =>
      dataSource.query(
        `INSERT INTO artinfo_visitor_daily_activity (visitor_id, day, user_id, page_views, paths)
         VALUES ($1, (now() AT TIME ZONE 'Asia/Seoul')::date - $2::int, $3, $4, $5::jsonb)`,
        [visitor, daysAgo, userId, paths.length, JSON.stringify(paths)],
      );
    // 오늘
    await insert('a', 0, null, ['/competitions/1']); // 콩쿠르 상세 하나만 보고 나감
    await insert('b', 0, null, ['/competitions/1', '/competitions/1']); // 새로고침 — 여전히 한 페이지
    await insert('c', 0, 1, ['/competitions/1', '/competitions/2', '/competitions/3']); // 상세 → 상세 → 상세 (추천 이동)
    await insert('d', 0, null, ['/competitions/1', '/competitions', '/competitions/4']); // 목록을 거쳐 다른 상세
    await insert('e', 0, null, ['/', '/performances/7']); // 홈 → 공연 상세
    await insert('f', 0, null, ['/jobs', '/jobs/3']); // 상세를 안 봄 — 집계 제외
    await insert('g', 0, null, ['/competitions/5?x=1', '/competitions/new']); // 숫자 id 가 아닌 경로는 상세가 아니다
    await insert('adm', 0, 9, ['/competitions/1', '/competitions/2']); // 관리자 — 제외
    // 어제
    await insert('a', 1, null, ['/performances/7', '/performances/8']);
    await insert('adm', 1, null, ['/performances/1']); // 관리자 브라우저(로그아웃 상태) — 제외
    // 범위 밖 (40일 전)
    await insert('h', 40, null, ['/competitions/1']);
    repository = new AdminStatsRepository(dataSource);
    [{ today, yesterday }] = await dataSource.query(
      `SELECT to_char((now() AT TIME ZONE 'Asia/Seoul')::date, 'YYYY-MM-DD') AS today,
              to_char((now() AT TIME ZONE 'Asia/Seoul')::date - 1, 'YYYY-MM-DD') AS yesterday`,
    );
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  it('하루 × 섹션별로 방문·한 페이지 이탈·상세 2개 이상·상세→상세 이동·본 상세 수를 센다', async () => {
    const rows = await repository.exploration(30);
    const sorted = [...rows].sort((x, y) => `${x.date}${x.section}`.localeCompare(`${y.date}${y.section}`));
    expect(sorted).toEqual([
      { date: yesterday, section: 'performances', visitors: 1, single_page: 0, multi_detail: 1, hopped: 1, details: 2 },
      { date: today, section: 'competitions', visitors: 4, single_page: 2, multi_detail: 2, hopped: 1, details: 7 },
      { date: today, section: 'performances', visitors: 1, single_page: 0, multi_detail: 0, hopped: 0, details: 1 },
    ]);
  });
});
