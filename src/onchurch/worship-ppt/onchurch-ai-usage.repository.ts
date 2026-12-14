import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';

const MONTH_USAGE_QUERY = `
  SELECT count(*)::int AS n FROM onchurch_ai_usages
  WHERE church_id = $1 AND kind = $2
    AND created_at >= (date_trunc('month', statement_timestamp() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul')
    AND created_at < ((date_trunc('month', statement_timestamp() AT TIME ZONE 'Asia/Seoul') + interval '1 month') AT TIME ZONE 'Asia/Seoul')`;

// 주보 올린 횟수('worship-order'), 만든 PPT 파일 수('worship-ppt'), 만들지 못한 횟수('worship-ppt-failed')를 교회별로 센다. 이번 달은 한국 시간 기준.
const WORSHIP_PPT_SUMMARY_QUERY = `
  WITH usage AS (
    SELECT church_id, kind, created_at,
      created_at >= (date_trunc('month', statement_timestamp() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul') AS this_month
    FROM onchurch_ai_usages
    WHERE kind IN ('worship-ppt', 'worship-order', 'worship-ppt-failed')
  )
  SELECT usage.church_id AS "churchId",
    church.name AS "churchName",
    church.slug AS "slug",
    COALESCE(owner.is_test, false) AS "isTest",
    (count(*) FILTER (WHERE kind = 'worship-ppt' AND this_month))::int AS "createdThisMonth",
    (count(*) FILTER (WHERE kind = 'worship-ppt'))::int AS "createdTotal",
    (count(*) FILTER (WHERE kind = 'worship-order' AND this_month))::int AS "analyzedThisMonth",
    (count(*) FILTER (WHERE kind = 'worship-order'))::int AS "analyzedTotal",
    (count(*) FILTER (WHERE kind = 'worship-ppt-failed' AND this_month))::int AS "failedThisMonth",
    (count(*) FILTER (WHERE kind = 'worship-ppt-failed'))::int AS "failedTotal",
    max(usage.created_at) AS "lastUsedAt"
  FROM usage
  LEFT JOIN onchurch_churches church ON church.id = usage.church_id
  LEFT JOIN onchurch_users owner ON owner.id = church.owner_id
  GROUP BY usage.church_id, church.name, church.slug, owner.is_test
  ORDER BY "lastUsedAt" DESC`;

export type WorshipPptUsageRow = {
  churchId: number;
  // 교회가 DB 에서 지워졌으면 null
  churchName: string | null;
  slug: string | null;
  isTest: boolean;
  createdThisMonth: number;
  createdTotal: number;
  analyzedThisMonth: number;
  analyzedTotal: number;
  failedThisMonth: number;
  failedTotal: number;
  lastUsedAt: Date;
};

/** 교회별 기능 사용 기록. */
@Injectable()
export class OnchurchAiUsageRepository implements OnModuleInit {
  private readonly logger = new Logger(OnchurchAiUsageRepository.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS onchurch_ai_usages (
          id SERIAL PRIMARY KEY,
          church_id INTEGER NOT NULL,
          user_id INTEGER NOT NULL,
          kind VARCHAR(40) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`);
      await this.dataSource.query(`CREATE INDEX IF NOT EXISTS idx_onchurch_ai_usages_church_kind_created ON onchurch_ai_usages (church_id, kind, created_at)`);
    } catch (e) {
      this.logger.error(`onchurch_ai_usages 준비 실패: ${(e as Error).message}`);
    }
  }

  /** 오늘(한국 시간) 이 교회가 해당 기능을 쓴 횟수 */
  async countToday(churchId: number, kind: string): Promise<number> {
    const rows: { n: string }[] = await this.dataSource.query(
      `SELECT count(*)::int AS n FROM onchurch_ai_usages
        WHERE church_id = $1 AND kind = $2
          AND created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul')`,
      [churchId, kind],
    );
    return Number(rows[0]?.n ?? 0);
  }

  async countThisMonth(churchId: number, kind: string): Promise<number> {
    const rows: { n: number }[] = await this.dataSource.query(MONTH_USAGE_QUERY, [churchId, kind]);
    return rows[0]?.n ?? 0;
  }

  /** 같은 교회의 동시 요청은 사용량을 차례로 차감한다. 한도에 도달하면 null. */
  async reserveThisMonth(churchId: number, userId: number, kind: string, limit: number): Promise<number | null> {
    return this.dataSource.transaction('READ COMMITTED', async manager => {
      await manager.query("SELECT pg_advisory_xact_lock(hashtext('onchurch_ai_usages:' || $1), $2)", [kind, churchId]);
      const rows: { remaining: number }[] = await manager.query(
        `WITH usage AS (${MONTH_USAGE_QUERY})
         INSERT INTO onchurch_ai_usages (church_id, user_id, kind, created_at)
         SELECT $1, $3, $2, statement_timestamp() FROM usage WHERE n < $4
         RETURNING ($4::int - (SELECT n FROM usage) - 1) AS remaining`,
        [churchId, kind, userId, limit],
      );
      return rows[0]?.remaining ?? null;
    });
  }

  /** 예배 PPT 를 한 번이라도 쓴 교회의 사용 횟수. 최근에 쓴 교회부터. */
  async summarizeWorshipPpt(): Promise<WorshipPptUsageRow[]> {
    return this.dataSource.query(WORSHIP_PPT_SUMMARY_QUERY);
  }

  async record(churchId: number, userId: number, kind: string): Promise<void> {
    await this.dataSource.query(`INSERT INTO onchurch_ai_usages (church_id, user_id, kind) VALUES ($1, $2, $3)`, [churchId, userId, kind]);
  }
}
