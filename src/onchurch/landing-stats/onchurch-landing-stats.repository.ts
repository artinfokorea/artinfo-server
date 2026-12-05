import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  LandingSection,
  LandingTrack,
  MAX_EVENTS_PER_VISIT,
  MERGED_LANDING_VERSIONS,
  PURGED_LANDING_VERSIONS,
  RETENTION_DAYS,
  SPLIT_LANDING_VERSIONS,
} from '@/onchurch/landing-stats/landing-visit';

export interface LandingStatsFilter {
  from: string;
  to: string;
  channel: string | null;
  environment: string | null;
  version: string | null;
}

export interface LandingStatsReport {
  trackingSince: Date | null;
  options: { channels: string[]; environments: string[]; versions: { version: string; headline: string; firstSeenAt: Date }[] };
  summary: {
    visitors: number;
    clicked: number;
    started: number;
    completed: number;
    medianSeconds: number | null;
    medianLoadMs: number | null;
    medianSecondsToClick: number | null;
    medianSecondsToComplete: number | null;
  };
  /** 랜딩을 거치지 않고 가입 화면으로 바로 온 방문 */
  direct: { visitors: number; completed: number };
  /** 가입 링크 문자: 버튼을 누른 방문·문자를 받은 방문(이 버전) / 문자 링크로 돌아온 방문(버전·환경 조건과 무관, 기간·경로만) */
  signupLink: { opened: number; sent: number; returned: number; returnedStarted: number; returnedCompleted: number; signedUpByPhone?: number };
  outcomes: { outcome: string; visitors: number }[];
  steps: { key: string; label: string; visitors: number; stoppedHere: number }[];
  fields: { key: string; label: string; visitors: number; stoppedHere: number }[];
  errors: { label: string; visitors: number; completed: number }[];
  /** 가입 화면에 처음 들어온 경로·머문 시간 — signup_visit 을 보낸 방문만 (2026-12-02 이후). touched = 입력칸을 누르거나 입력함 */
  signup: {
    measured: number;
    entries: { key: string; label: string; section: string | null; visitors: number; touched: number; completed: number; medianSeconds: number }[];
    /** 가입하지 않은 방문이 가입 화면에 머문 시간 */
    leftTimes: { bucket: string; visitors: number; touched: number }[];
  };
  sections: {
    version: string;
    visitors: number;
    items: { key: string; label: string; visitors: number; avgSeconds: number; stoppedHere: number }[];
  } | null;
  clicks: { name: string; section: string | null; label: string; visitors: number; started: number; completed: number }[];
  breakdowns: { dimension: string; value: string; visitors: number; bounced: number; clicked: number; started: number; completed: number }[];
  daily: { date: string; visitors: number; started: number; completed: number }[];
}

const KST = `AT TIME ZONE 'Asia/Seoul'`;

/** 기간·방문 경로·접속 환경 조건 ($1~$4). 기간은 방문을 시작한 한국 날짜 기준 */
const BASE_WHERE = `v.started_at >= ($1::date::timestamp ${KST})
  AND v.started_at < (($2::date + 1)::timestamp ${KST})
  AND ($3::text IS NULL OR v.channel = $3)
  AND ($4::text IS NULL OR v.environment = $4)`;

/**
 * 랜딩을 본 방문 한 건 = 한 행. outcome 은 서로 겹치지 않아 모두 더하면 방문자 수가 된다(위에서부터 먼저 맞는 것).
 */
const VISITS_CTE = `WITH f AS (
  SELECT v.*, e.*,
    CASE
      WHEN e.completed THEN 'completed'
      WHEN e.link_sent THEN 'link_sent'
      WHEN e.started THEN 'signup_left'
      WHEN e.clicked THEN 'clicked_only'
      WHEN e.contacted THEN 'contacted'
      WHEN e.viewed_site THEN 'viewed_site'
      WHEN v.landing_seconds < 10 THEN 'bounced'
      WHEN e.section_count <= 1 THEN 'first_screen'
      ELSE 'browsed'
    END AS outcome
  FROM onchurch_landing_visits v
  CROSS JOIN LATERAL (
    SELECT
      COALESCE(bool_or(name = 'signup_complete'), false) AS completed,
      COALESCE(bool_or(name = 'signup_step'), false) AS started,
      COALESCE(bool_or(name = 'click_signup'), false) AS clicked,
      COALESCE(bool_or(name = 'click_contact'), false) AS contacted,
      COALESCE(bool_or(name = 'click_signup_link_sent'), false) AS link_sent,
      COALESCE(bool_or(name = 'click_site'), false) AS viewed_site,
      COUNT(*) FILTER (WHERE name = 'section_view') AS section_count,
      MIN(created_at) FILTER (WHERE name = 'click_signup') AS clicked_at,
      MIN(created_at) FILTER (WHERE name = 'signup_step') AS signup_at,
      MIN(created_at) FILTER (WHERE name = 'signup_complete') AS completed_at
    FROM onchurch_landing_events WHERE visit_id = v.id
  ) e
  WHERE ${BASE_WHERE} AND v.landing_version IS NOT NULL AND ($5::text IS NULL OR v.landing_version = $5)
)`;

/**
 * 랜딩 전환 분석 — 방문(브라우저 한 개, 최대 7일)마다 한 행, 같은 행동은 방문당 한 번만 센다.
 * synchronize:false 라 기동 시 멱등 DDL 로 테이블을 보장한다.
 */
@Injectable()
export class OnchurchLandingStatsRepository implements OnModuleInit {
  private readonly logger = new Logger(OnchurchLandingStatsRepository.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureSchema();
    } catch (error) {
      this.logger.error(`랜딩 전환 분석 테이블 생성 실패: ${error}`);
    }
  }

  /** 기간(한국 날짜) 안에 가입한 회원의 휴대폰 번호 — 가입 링크 문자를 받았던 번호인지 맞춰 보는 데만 쓴다 */
  async signupPhones(from: string, to: string): Promise<string[]> {
    const rows: { phone: string }[] = await this.dataSource.query(
      `SELECT phone FROM onchurch_users
        WHERE deleted_at IS NULL AND phone IS NOT NULL
          AND created_at >= ($1::date::timestamp - interval '9 hours') AND created_at < (($2::date + 1)::timestamp - interval '9 hours')`,
      [from, to],
    );
    return rows.map(r => r.phone);
  }

  async ensureSchema(): Promise<void> {
    await this.dataSource.query(`CREATE TABLE IF NOT EXISTS onchurch_landing_versions (
      version       VARCHAR(16) PRIMARY KEY,
      headline      VARCHAR(120) NOT NULL,
      sections      JSONB NOT NULL DEFAULT '[]',
      first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    await this.dataSource.query(`CREATE TABLE IF NOT EXISTS onchurch_landing_visits (
      id              UUID PRIMARY KEY,
      started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      landing_version VARCHAR(16),
      channel         VARCHAR(120) NOT NULL,
      campaign        VARCHAR(100),
      content         VARCHAR(100),
      environment     VARCHAR(40) NOT NULL,
      landing_seconds INTEGER NOT NULL DEFAULT 0,
      load_ms         INTEGER,
      visit_count     INTEGER NOT NULL DEFAULT 1
    )`);
    await this.dataSource.query(`CREATE INDEX IF NOT EXISTS idx_onchurch_landing_visits_started ON onchurch_landing_visits (started_at)`);
    await this.dataSource.query(`CREATE TABLE IF NOT EXISTS onchurch_landing_events (
      visit_id   UUID NOT NULL REFERENCES onchurch_landing_visits (id) ON DELETE CASCADE,
      name       VARCHAR(30) NOT NULL,
      key        VARCHAR(120) NOT NULL,
      label      VARCHAR(120) NOT NULL,
      section    VARCHAR(120),
      pos        INTEGER NOT NULL DEFAULT 0,
      seconds    INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (visit_id, name, key)
    )`);
    for (const [from, to] of MERGED_LANDING_VERSIONS) await this.mergeVersion(from, to);
    for (const split of SPLIT_LANDING_VERSIONS) await this.splitVersion(split);
    for (const purge of PURGED_LANDING_VERSIONS) await this.purgeVersion(purge);
  }

  /** 이미 지웠으면 아무것도 지우지 않는다. 버전이 처음 보인 때도 before 로 맞춘다 */
  private async purgeVersion({ version, before }: (typeof PURGED_LANDING_VERSIONS)[number]): Promise<void> {
    const removed: unknown[] = await this.dataSource.query(
      `DELETE FROM onchurch_landing_visits WHERE landing_version = $1 AND started_at < $2::timestamptz RETURNING id`,
      [version, before],
    );
    await this.dataSource.query(`UPDATE onchurch_landing_versions SET first_seen_at = $2::timestamptz WHERE version = $1 AND first_seen_at < $2::timestamptz`, [
      version,
      before,
    ]);
    if (removed.length > 0) this.logger.log(`전환 버전 ${version}: ${before} 이전 방문 ${removed.length}건 지움`);
  }

  /** 한 문장이라 중간에 실패하면 전부 되돌아가고, 이미 옮겼으면 아무것도 바꾸지 않는다 */
  private async splitVersion({ from, to, marker, since, until }: (typeof SPLIT_LANDING_VERSIONS)[number]): Promise<void> {
    await this.dataSource.query(
      `WITH kept AS (
         INSERT INTO onchurch_landing_versions AS ver (version, headline, sections, first_seen_at)
         SELECT $2::varchar, headline, sections, $4::timestamptz FROM onchurch_landing_versions WHERE version = $1::varchar
         ON CONFLICT (version) DO UPDATE SET first_seen_at = LEAST(ver.first_seen_at, EXCLUDED.first_seen_at)
       )
       UPDATE onchurch_landing_visits v SET landing_version = $2::varchar
        WHERE v.landing_version = $1::varchar AND v.started_at < $5::timestamptz
          AND (v.started_at >= $4::timestamptz OR EXISTS (
            SELECT 1 FROM onchurch_landing_events e WHERE e.visit_id = v.id AND e.name = 'signup_step' AND e.key = $3::varchar))`,
      [from, to, marker, since, until],
    );
  }

  /** 한 문장이라 중간에 실패하면 전부 되돌아가고, 이미 합쳤으면 아무것도 바꾸지 않는다 */
  private async mergeVersion(from: string, to: string): Promise<void> {
    await this.dataSource.query(
      `WITH kept AS (
         INSERT INTO onchurch_landing_versions AS ver (version, headline, sections, first_seen_at)
         SELECT $2::varchar, headline, sections, first_seen_at FROM onchurch_landing_versions WHERE version = $1::varchar
         ON CONFLICT (version) DO UPDATE SET first_seen_at = LEAST(ver.first_seen_at, EXCLUDED.first_seen_at)
       ), moved AS (
         UPDATE onchurch_landing_visits SET landing_version = $2::varchar WHERE landing_version = $1::varchar
       )
       DELETE FROM onchurch_landing_versions WHERE version = $1::varchar`,
      [from, to],
    );
  }

  async save(track: LandingTrack, channel: string, environment: string): Promise<void> {
    const { landing, source } = track;
    if (landing) {
      await this.dataSource.query(
        `INSERT INTO onchurch_landing_versions (version, headline, sections) VALUES ($1, $2, $3::jsonb) ON CONFLICT (version) DO NOTHING`,
        [landing.version, landing.headline, JSON.stringify(landing.sections)],
      );
    }
    // 방문 경로·버전은 처음 값을 지키고, 머문 시간·방문 횟수는 큰 값으로만 바꾼다(요청이 늦게·두 번 와도 안전)
    await this.dataSource.query(
      `INSERT INTO onchurch_landing_visits AS v
         (id, landing_version, channel, campaign, content, environment, landing_seconds, load_ms, visit_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         landing_version = COALESCE(v.landing_version, EXCLUDED.landing_version),
         landing_seconds = GREATEST(v.landing_seconds, EXCLUDED.landing_seconds),
         load_ms = COALESCE(v.load_ms, EXCLUDED.load_ms),
         visit_count = GREATEST(v.visit_count, EXCLUDED.visit_count)`,
      [track.visitId, landing?.version ?? null, channel, source.utmCampaign, source.utmContent, environment, track.seconds, track.loadMs, track.visitCount],
    );
    for (const event of track.events) {
      await this.dataSource.query(
        `INSERT INTO onchurch_landing_events AS e (visit_id, name, key, label, section, pos, seconds)
         SELECT $1::uuid, $2::varchar, $3::varchar, $4::varchar, $5::varchar, $6::int, $7::int
          WHERE $2::varchar = 'signup_complete'
             OR (SELECT COUNT(*) FROM onchurch_landing_events WHERE visit_id = $1::uuid) < ${MAX_EVENTS_PER_VISIT}
         ON CONFLICT (visit_id, name, key) DO UPDATE SET seconds = GREATEST(e.seconds, EXCLUDED.seconds)`,
        [track.visitId, event.name, event.key, event.label, event.section, event.pos, event.seconds],
      );
    }
  }

  async deleteExpired(): Promise<void> {
    await this.dataSource.query(`DELETE FROM onchurch_landing_visits WHERE started_at < now() - interval '${RETENTION_DAYS} days'`);
    await this.dataSource.query(
      `DELETE FROM onchurch_landing_versions ver
        WHERE ver.first_seen_at < now() - interval '${RETENTION_DAYS} days'
          AND NOT EXISTS (SELECT 1 FROM onchurch_landing_visits v WHERE v.landing_version = ver.version)`,
    );
  }

  async report(filter: LandingStatsFilter): Promise<LandingStatsReport> {
    const base = [filter.from, filter.to, filter.channel, filter.environment];
    const params = [...base, filter.version];
    const query = <T>(sql: string): Promise<T[]> => this.dataSource.query(`${VISITS_CTE} ${sql}`, params);

    const [since] = await this.dataSource.query(`SELECT MIN(started_at) AS "trackingSince" FROM onchurch_landing_visits`);
    const [summary] = await query<LandingStatsReport['summary']>(`SELECT
        COUNT(*)::int AS visitors,
        (COUNT(*) FILTER (WHERE clicked))::int AS clicked,
        (COUNT(*) FILTER (WHERE started))::int AS started,
        (COUNT(*) FILTER (WHERE completed))::int AS completed,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY landing_seconds)::float AS "medianSeconds",
        percentile_cont(0.5) WITHIN GROUP (ORDER BY load_ms)::float AS "medianLoadMs",
        percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM clicked_at - started_at)::float)::float AS "medianSecondsToClick",
        percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM completed_at - signup_at)::float)::float AS "medianSecondsToComplete"
      FROM f`);
    const [direct] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS visitors,
              (COUNT(*) FILTER (WHERE EXISTS (
                SELECT 1 FROM onchurch_landing_events e WHERE e.visit_id = v.id AND e.name = 'signup_complete')))::int AS completed
         FROM onchurch_landing_visits v WHERE ${BASE_WHERE} AND v.landing_version IS NULL`,
      base,
    );

    const [linkUse] = await query<{ opened: number; sent: number }>(`SELECT
        (COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM onchurch_landing_events e WHERE e.visit_id = f.id AND e.name = 'click_signup_link')))::int AS opened,
        (COUNT(*) FILTER (WHERE f.link_sent))::int AS sent
      FROM f`);
    const [linkReturn] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS returned,
              (COUNT(*) FILTER (WHERE EXISTS (
                SELECT 1 FROM onchurch_landing_events e WHERE e.visit_id = v.id AND e.name = 'signup_step')))::int AS "returnedStarted",
              (COUNT(*) FILTER (WHERE EXISTS (
                SELECT 1 FROM onchurch_landing_events e WHERE e.visit_id = v.id AND e.name = 'signup_complete')))::int AS "returnedCompleted"
         FROM onchurch_landing_visits v
        WHERE v.started_at >= ($1::date::timestamp ${KST}) AND v.started_at < (($2::date + 1)::timestamp ${KST}) AND v.channel = '가입 링크 문자'`,
      [params[0], params[1]],
    );

    return {
      trackingSince: since?.trackingSince ?? null,
      options: await this.options(filter),
      summary,
      direct,
      signupLink: { ...linkUse, ...linkReturn },
      outcomes: await query(`SELECT outcome, COUNT(*)::int AS visitors FROM f GROUP BY outcome`),
      steps: await query(this.progressSql('signup_step')),
      fields: await query(this.progressSql('signup_field')),
      errors: await query(`SELECT (array_agg(e.label ORDER BY e.created_at DESC))[1] AS label, COUNT(*)::int AS visitors,
          (COUNT(*) FILTER (WHERE f.completed))::int AS completed
        FROM f JOIN onchurch_landing_events e ON e.visit_id = f.id AND e.name = 'signup_error'
        GROUP BY e.key ORDER BY visitors DESC LIMIT 20`),
      signup: await this.signup(query),
      sections: await this.sections(params, query),
      clicks: await query(`SELECT e.name, e.section, e.label, COUNT(DISTINCT f.id)::int AS visitors,
          (COUNT(DISTINCT f.id) FILTER (WHERE f.started))::int AS started,
          (COUNT(DISTINCT f.id) FILTER (WHERE f.completed))::int AS completed
        FROM f JOIN onchurch_landing_events e ON e.visit_id = f.id AND e.name LIKE 'click\\_%'
        GROUP BY e.name, e.section, e.label ORDER BY (e.name = 'click_signup') DESC, visitors DESC LIMIT 30`),
      breakdowns: await query(`SELECT d.dimension, d.value, COUNT(*)::int AS visitors,
          (COUNT(*) FILTER (WHERE f.outcome = 'bounced'))::int AS bounced,
          (COUNT(*) FILTER (WHERE f.clicked))::int AS clicked,
          (COUNT(*) FILTER (WHERE f.started))::int AS started,
          (COUNT(*) FILTER (WHERE f.completed))::int AS completed
        FROM f CROSS JOIN LATERAL (VALUES
          ('version', f.landing_version::text),
          ('channel', f.channel::text),
          ('campaign', f.campaign::text),
          ('content', f.content::text),
          ('environment', f.environment::text),
          ('load', CASE WHEN f.load_ms IS NULL THEN NULL WHEN f.load_ms < 2000 THEN 'fast' WHEN f.load_ms < 4000 THEN 'normal' ELSE 'slow' END),
          ('revisit', CASE WHEN f.visit_count > 1 THEN 'returning' ELSE 'once' END),
          ('weekday', EXTRACT(ISODOW FROM f.started_at ${KST})::int::text),
          ('hour', (EXTRACT(HOUR FROM f.started_at ${KST})::int / 3 * 3)::text)
        ) AS d(dimension, value)
        WHERE d.value IS NOT NULL GROUP BY d.dimension, d.value ORDER BY d.dimension, visitors DESC`),
      daily: await query(`SELECT to_char(started_at ${KST}, 'YYYY-MM-DD') AS date, COUNT(*)::int AS visitors,
          (COUNT(*) FILTER (WHERE started))::int AS started,
          (COUNT(*) FILTER (WHERE completed))::int AS completed
        FROM f GROUP BY 1 ORDER BY 1`),
    };
  }

  private async signup(query: <T>(sql: string) => Promise<T[]>): Promise<LandingStatsReport['signup']> {
    // 탭을 여러 개 열면 경로가 둘 이상 남을 수 있어, 방문마다 처음 들어온 경로 하나만 쓴다
    const cte = `, s AS (
        SELECT DISTINCT ON (f.id) e.key, e.label, e.section, e.created_at, f.completed,
               MAX(e.seconds) OVER (PARTITION BY f.id) AS seconds,
               EXISTS (SELECT 1 FROM onchurch_landing_events x WHERE x.visit_id = f.id AND x.name = 'signup_field') AS touched
          FROM f JOIN onchurch_landing_events e ON e.visit_id = f.id AND e.name = 'signup_visit'
         ORDER BY f.id, e.created_at, e.key
      )`;
    const entries = await query<LandingStatsReport['signup']['entries'][number]>(`${cte}
      SELECT key, (array_agg(label ORDER BY created_at DESC))[1] AS label, (array_agg(section ORDER BY created_at DESC))[1] AS section,
             COUNT(*)::int AS visitors,
             (COUNT(*) FILTER (WHERE touched))::int AS touched,
             (COUNT(*) FILTER (WHERE completed))::int AS completed,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds)::float AS "medianSeconds"
        FROM s GROUP BY key ORDER BY visitors DESC, key`);
    const leftTimes = await query<LandingStatsReport['signup']['leftTimes'][number]>(`${cte}
      SELECT CASE WHEN seconds < 3 THEN 'under3' WHEN seconds < 10 THEN 'under10' WHEN seconds < 30 THEN 'under30' ELSE 'over30' END AS bucket,
             COUNT(*)::int AS visitors, (COUNT(*) FILTER (WHERE touched))::int AS touched
        FROM s WHERE NOT completed GROUP BY 1`);
    return { measured: entries.reduce((sum, entry) => sum + entry.visitors, 0), entries, leftTimes };
  }

  /** 단계·입력칸별 도달한 방문 수와, 가입을 마치지 않은 방문이 가장 멀리 간 곳(stoppedHere) */
  private progressSql(name: 'signup_step' | 'signup_field'): string {
    return `, p AS (
        SELECT e.*, f.completed, ROW_NUMBER() OVER (PARTITION BY f.id ORDER BY e.pos DESC, e.created_at DESC) AS rn
          FROM f JOIN onchurch_landing_events e ON e.visit_id = f.id AND e.name = '${name}'
      )
      SELECT key, (array_agg(label ORDER BY created_at DESC))[1] AS label, COUNT(*)::int AS visitors,
             (COUNT(*) FILTER (WHERE rn = 1 AND NOT completed))::int AS "stoppedHere"
        FROM p GROUP BY key ORDER BY (array_agg(pos ORDER BY created_at DESC))[1]`;
  }

  /** 섹션 구성은 버전마다 다르므로 한 버전만 본다 — 고른 버전, 없으면 가장 최근에 방문이 있었던 버전 */
  private async sections(params: unknown[], query: <T>(sql: string) => Promise<T[]>): Promise<LandingStatsReport['sections']> {
    const [current] = await query<{ version: string; sections: LandingSection[]; visitors: number }>(
      `SELECT ver.version, ver.sections, COUNT(*)::int AS visitors
         FROM f JOIN onchurch_landing_versions ver ON ver.version = f.landing_version
        GROUP BY ver.version, ver.sections ORDER BY MAX(f.started_at) DESC LIMIT 1`,
    );
    if (!current) return null;

    const rows: { key: string; visitors: number; avgSeconds: number; stoppedHere: number }[] = await this.dataSource.query(
      `${VISITS_CTE}, p AS (
         SELECT e.key, e.seconds, f.clicked OR f.started AS went_on,
                ROW_NUMBER() OVER (PARTITION BY f.id ORDER BY e.pos DESC) AS rn
           FROM f JOIN onchurch_landing_events e ON e.visit_id = f.id AND e.name = 'section_view'
       )
       SELECT key, COUNT(*)::int AS visitors, AVG(seconds)::float AS "avgSeconds",
              (COUNT(*) FILTER (WHERE rn = 1 AND NOT went_on))::int AS "stoppedHere"
         FROM p GROUP BY key`,
      [...params.slice(0, 4), current.version],
    );
    const byKey = new Map(rows.map(row => [row.key, row]));
    // 아무도 보지 않은 섹션도 0 으로 보여야 하므로 버전에 저장된 목록을 기준으로 만든다
    return {
      version: current.version,
      visitors: current.visitors,
      items: current.sections.map(section => {
        const row = byKey.get(section.key);
        return { ...section, visitors: row?.visitors ?? 0, avgSeconds: row?.avgSeconds ?? 0, stoppedHere: row?.stoppedHere ?? 0 };
      }),
    };
  }

  /** 필터 선택지는 고른 필터와 상관없이 기간 안의 값을 모두 보여준다 */
  private async options(filter: LandingStatsFilter): Promise<LandingStatsReport['options']> {
    const range = [filter.from, filter.to, null, null];
    const distinct = (column: 'channel' | 'environment'): Promise<{ value: string }[]> =>
      this.dataSource.query(
        `SELECT v.${column} AS value FROM onchurch_landing_visits v
          WHERE ${BASE_WHERE} AND v.landing_version IS NOT NULL GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 50`,
        range,
      );
    return {
      channels: (await distinct('channel')).map(row => row.value),
      environments: (await distinct('environment')).map(row => row.value),
      versions: await this.dataSource.query(
        `SELECT ver.version, ver.headline, ver.first_seen_at AS "firstSeenAt" FROM onchurch_landing_versions ver
          WHERE EXISTS (SELECT 1 FROM onchurch_landing_visits v WHERE v.landing_version = ver.version AND ${BASE_WHERE})
          ORDER BY ver.first_seen_at DESC LIMIT 50`,
        range,
      ),
    };
  }
}
