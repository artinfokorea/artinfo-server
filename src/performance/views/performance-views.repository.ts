import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { VISITOR_NOT_ADMIN_SQL } from '@/admin/domain/artinfo-admin-policy';

/** 공연 일별 조회수 (artinfo_performance_daily_views) — 방문 기록(paths)에서 집계해 저장한다 */
@Injectable()
export class PerformanceViewsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** from~to(KST 날짜, 양끝 포함) 를 지우고 다시 넣는다 — 몇 번 돌려도 같은 결과 */
  async rollup(from: string, to: string): Promise<void> {
    await this.dataSource.transaction(async manager => {
      await manager.query(`DELETE FROM artinfo_performance_daily_views WHERE day BETWEEN $1::date AND $2::date`, [from, to]);
      await manager.query(
        `INSERT INTO artinfo_performance_daily_views (performance_id, day, views)
         SELECT substring(t.p FROM '^/performances/([0-9]+)$')::int, a.day, count(DISTINCT a.visitor_id)::int
           FROM artinfo_visitor_daily_activity a
          CROSS JOIN LATERAL jsonb_array_elements_text(a.paths) AS t(p)
          WHERE a.day BETWEEN $1::date AND $2::date
            AND t.p ~ '^/performances/[0-9]+$'
            AND ${VISITOR_NOT_ADMIN_SQL}
          GROUP BY 1, 2`,
        [from, to],
      );
    });
  }

  /** 마지막 집계일과 경로가 남은 방문 기록의 첫날 (없으면 null) */
  async bounds(): Promise<{ lastRolledUp: string | null; firstActivity: string | null }> {
    const [row] = await this.dataSource.query(
      `SELECT (SELECT to_char(max(day), 'YYYY-MM-DD') FROM artinfo_performance_daily_views) AS last_rolled_up,
              (SELECT to_char(min(day), 'YYYY-MM-DD') FROM artinfo_visitor_daily_activity WHERE paths <> '[]'::jsonb) AS first_activity`,
    );
    return { lastRolledUp: row?.last_rolled_up ?? null, firstActivity: row?.first_activity ?? null };
  }
}
