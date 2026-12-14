import { openInEnabledPages } from '@/onchurch/site-import/site-import-pages';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ExtractedWorship, SiteApplyRequest, SiteApplyResult, SiteExtraction } from '@/onchurch/site-import/site-import.types';

export type SiteImportStatus = 'extracting' | 'extracted' | 'applying' | 'applied' | 'failed';

export type SiteImportJobRow = {
  id: number;
  churchId: number;
  userId: number;
  sourceUrl: string;
  status: SiteImportStatus;
  progress: string | null;
  result: SiteExtraction | null;
  applyRequest: SiteApplyRequest | null;
  applied: SiteApplyResult | null;
  error: string | null;
  /** 마지막으로 진행 상황을 남긴 뒤 지난 초. 서버가 다시 켜져 멈춘 작업을 가려낸다. */
  idleSeconds: number;
  createdAt: Date;
  updatedAt: Date;
};

const COLUMNS = `id, church_id AS "churchId", user_id AS "userId", source_url AS "sourceUrl", status, progress, result,
  apply_request AS "applyRequest", applied, error, EXTRACT(EPOCH FROM (now() - updated_at))::int AS "idleSeconds",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

/** 기존 홈페이지 가져오기 작업과, 적용할 때 쓰는 교회 정보·담임목사·예배 시간 저장. */
// 가져오기로 더하는 교회 소개 항목 표(열 이름 화이트리스트).
const APPEND_TABLES = {
  onchurch_visions: { columns: ['ko', 'description'], active: false },
  onchurch_histories: { columns: ['year', 'title', 'description'], active: false },
  onchurch_staffs: { columns: ['name', 'role'], active: false },
  onchurch_transportations: { columns: ['icon', 'tag', 'title', 'description'], active: true },
  onchurch_banners: { columns: ['title', 'image_url'], active: true },
} as const;
export type AppendTable = keyof typeof APPEND_TABLES;

@Injectable()
export class SiteImportRepository implements OnModuleInit {
  private readonly logger = new Logger(SiteImportRepository.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    try {
      // onchurch-site-import-jobs.ddl.sql 과 같은 내용
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS onchurch_site_import_jobs (
          id SERIAL PRIMARY KEY,
          church_id INTEGER NOT NULL,
          user_id INTEGER NOT NULL,
          source_url VARCHAR(500) NOT NULL,
          status VARCHAR(20) NOT NULL DEFAULT 'extracting',
          progress VARCHAR(200),
          result JSONB,
          apply_request JSONB,
          applied JSONB,
          error TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`);
      await this.dataSource.query(
        `CREATE INDEX IF NOT EXISTS idx_onchurch_site_import_jobs_church_created ON onchurch_site_import_jobs (church_id, created_at DESC)`,
      );
    } catch (e) {
      this.logger.error(`onchurch_site_import_jobs 준비 실패: ${(e as Error).message}`);
    }
  }

  async create(churchId: number, userId: number, sourceUrl: string): Promise<SiteImportJobRow> {
    const rows: SiteImportJobRow[] = await this.dataSource.query(
      `INSERT INTO onchurch_site_import_jobs (church_id, user_id, source_url, progress) VALUES ($1, $2, $3, '준비 중') RETURNING ${COLUMNS}`,
      [churchId, userId, sourceUrl],
    );
    return rows[0];
  }

  async findById(id: number): Promise<SiteImportJobRow | null> {
    const rows: SiteImportJobRow[] = await this.dataSource.query(`SELECT ${COLUMNS} FROM onchurch_site_import_jobs WHERE id = $1`, [id]);
    return rows[0] ?? null;
  }

  async findLatest(churchId: number): Promise<SiteImportJobRow | null> {
    const rows: SiteImportJobRow[] = await this.dataSource.query(
      `SELECT ${COLUMNS} FROM onchurch_site_import_jobs WHERE church_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [churchId],
    );
    return rows[0] ?? null;
  }

  /** 최근 24시간 안에 시작한 추출 수 */
  async countRecent(churchId: number): Promise<number> {
    const rows: { n: number }[] = await this.dataSource.query(
      `SELECT count(*)::int AS n FROM onchurch_site_import_jobs WHERE church_id = $1 AND created_at > now() - interval '24 hours'`,
      [churchId],
    );
    return rows[0]?.n ?? 0;
  }

  async setProgress(id: number, progress: string): Promise<void> {
    await this.dataSource.query(`UPDATE onchurch_site_import_jobs SET progress = $2, updated_at = now() WHERE id = $1`, [id, progress.slice(0, 200)]);
  }

  async markExtracted(id: number, result: SiteExtraction): Promise<void> {
    await this.dataSource.query(
      `UPDATE onchurch_site_import_jobs SET status = 'extracted', result = $2::jsonb, progress = NULL, error = NULL, updated_at = now() WHERE id = $1`,
      [id, JSON.stringify(result)],
    );
  }

  async markFailed(id: number, error: string): Promise<void> {
    await this.dataSource.query(`UPDATE onchurch_site_import_jobs SET status = 'failed', progress = NULL, error = $2, updated_at = now() WHERE id = $1`, [
      id,
      error.slice(0, 1000),
    ]);
  }

  /** 추출이 끝난 작업만 적용 중으로 바꾼다. 바꿨으면 true(두 번 눌러도 한 번만 돈다). */
  async startApplying(id: number, request: SiteApplyRequest): Promise<boolean> {
    const rows = await this.dataSource.query(
      `UPDATE onchurch_site_import_jobs SET status = 'applying', apply_request = $2::jsonb, progress = '적용 준비 중', error = NULL, updated_at = now()
       WHERE id = $1 AND (status IN ('extracted', 'applied') OR (status = 'applying' AND updated_at < now() - interval '30 minutes')) RETURNING id`,
      [id, JSON.stringify(request)],
    );
    return (Array.isArray(rows?.[0]) ? rows[0] : rows).length > 0;
  }

  async markApplied(id: number, applied: SiteApplyResult): Promise<void> {
    await this.dataSource.query(
      `UPDATE onchurch_site_import_jobs SET status = 'applied', applied = $2::jsonb, progress = NULL, updated_at = now() WHERE id = $1`,
      [id, JSON.stringify(applied)],
    );
  }

  /** 적용이 중간에 실패하면 다시 고를 수 있게 추출 끝 상태로 돌려 둔다. */
  async markApplyFailed(id: number, error: string): Promise<void> {
    await this.dataSource.query(`UPDATE onchurch_site_import_jobs SET status = 'extracted', progress = NULL, error = $2, updated_at = now() WHERE id = $1`, [
      id,
      error.slice(0, 1000),
    ]);
  }

  /** 이미 옮긴 글의 가져오기 기록 키 */
  async importedKeys(churchId: number, keys: string[]): Promise<Set<string>> {
    if (keys.length === 0) return new Set();
    const rows: { source_key: string }[] = await this.dataSource.query(
      `SELECT source_key FROM onchurch_import_logs WHERE church_id = $1 AND source_key = ANY($2::varchar[])`,
      [churchId, keys],
    );
    return new Set(rows.map(r => r.source_key));
  }

  // ── 적용: 교회 정보

  /** 가져온 내용이 들어간 페이지를 켜고(enabled_pages) 그 홈 섹션 디자인을 추천 조합으로 맞춘다. 색·다른 섹션은 그대로. */
  async openPages(churchId: number, pages: string[], sections: Record<string, string>): Promise<void> {
    if (pages.length === 0 && Object.keys(sections).length === 0) return;
    await this.dataSource.transaction(async m => {
      const rows: { enabled_pages: unknown; site_design: { colors?: unknown; sections?: Record<string, string> } | null }[] = await m.query(
        `SELECT enabled_pages, site_design FROM onchurch_churches WHERE id = $1 FOR UPDATE`,
        [churchId],
      );
      if (rows.length === 0) return;
      const current = Array.isArray(rows[0].enabled_pages) ? rows[0].enabled_pages.filter((p): p is string => typeof p === 'string') : [];
      const design = rows[0].site_design ?? { colors: null, sections: {} };
      const nextDesign = { colors: design.colors ?? null, sections: { ...(design.sections ?? {}), ...sections } };
      await m.query(`UPDATE onchurch_churches SET enabled_pages = $2::jsonb, site_design = $3::jsonb, updated_at = now() WHERE id = $1`, [
        churchId,
        JSON.stringify(openInEnabledPages(current, pages, Object.keys(sections))),
        JSON.stringify(nextDesign),
      ]);
    });
  }

  async updateChurchContact(churchId: number, fields: { address?: string; phone?: string; email?: string; tagline?: string }): Promise<void> {
    const sets: string[] = [];
    const params: unknown[] = [churchId];
    for (const [column, value] of Object.entries(fields)) {
      if (!value) continue;
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    }
    if (sets.length === 0) return;
    await this.dataSource.query(`UPDATE onchurch_churches SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, params);
  }

  /** 담임목사 이름·인사말. 이미 있으면 바꾸고(인사말이 없으면 기존 인사말 유지), 없으면 만든다. */
  async upsertPastor(churchId: number, name: string, message: string | null): Promise<void> {
    // 운영 DB 에 church_id 유일 제약이 있는지 장담할 수 없어 ON CONFLICT 대신 바꾸고, 없으면 넣는다.
    await this.dataSource.transaction(async m => {
      await m.query(`SELECT pg_advisory_xact_lock(hashtext('onchurch_pastors'), $1)`, [churchId]);
      const updated = await m.query(
        `UPDATE onchurch_pastors SET name = $2, message = COALESCE($3, message), deleted_at = NULL, updated_at = now() WHERE church_id = $1 RETURNING id`,
        [churchId, name.slice(0, 80), message],
      );
      if ((Array.isArray(updated?.[0]) ? updated[0] : updated).length > 0) return;
      await m.query(`INSERT INTO onchurch_pastors (church_id, name, role, message, created_at, updated_at) VALUES ($1, $2, '담임목사', $3, now(), now())`, [
        churchId,
        name.slice(0, 80),
        message,
      ]);
    });
  }

  /** 예배 시간을 뒤에 붙인다. 이름·시간이 같은 예배가 이미 있으면 건너뛴다. 넣은 수. */
  /**
   * 교회 소개 항목(비전·연혁·섬기는 사람들·교통편·배너)을 기존 목록 뒤에 더한다. 같은 항목(keys 가 모두 같음)은 건너뛴다.
   * table·열 이름은 이 파일 안의 상수만 넘긴다.
   */
  async appendRows(table: AppendTable, churchId: number, keys: string[], rows: Record<string, string | null>[]): Promise<number> {
    if (rows.length === 0) return 0;
    const spec = APPEND_TABLES[table];
    return this.dataSource.transaction(async m => {
      const existing: Record<string, string | null>[] = await m.query(`SELECT ${keys.join(', ')} FROM ${table} WHERE church_id = $1 AND deleted_at IS NULL`, [
        churchId,
      ]);
      const max: { max: number | null }[] = await m.query(`SELECT MAX(sort_order) AS max FROM ${table} WHERE church_id = $1`, [churchId]);
      let order = (max[0]?.max ?? 0) + 1;
      let inserted = 0;
      for (const row of rows) {
        if (existing.some(e => keys.every(k => (e[k] ?? null) === (row[k] ?? null)))) continue;
        const columns = spec.columns.filter(c => c in row);
        const values = columns.map(c => row[c] ?? null);
        const placeholders = columns.map((_, i) => `$${i + 2}`);
        await m.query(
          `INSERT INTO ${table} (church_id, ${columns.join(', ')}, sort_order${spec.active ? ', is_active' : ''}, created_at, updated_at)
           VALUES ($1, ${placeholders.join(', ')}, ${order++}${spec.active ? ', true' : ''}, now(), now())`,
          [churchId, ...values],
        );
        existing.push(row);
        inserted += 1;
      }
      return inserted;
    });
  }

  async appendWorships(churchId: number, worships: ExtractedWorship[]): Promise<number> {
    return this.dataSource.transaction(async m => {
      const existing: { name: string; time: string }[] = await m.query(
        `SELECT name, time FROM onchurch_worship_services WHERE church_id = $1 AND deleted_at IS NULL`,
        [churchId],
      );
      const max: { max: number | null }[] = await m.query(`SELECT MAX(sort_order) AS max FROM onchurch_worship_services WHERE church_id = $1`, [churchId]);
      let order = (max[0]?.max ?? 0) + 1;
      let inserted = 0;
      for (const w of worships) {
        if (existing.some(e => e.name === w.name && e.time === w.time)) continue;
        await m.query(
          `INSERT INTO onchurch_worship_services (church_id, tag, name, time, meta, is_featured, sort_order, is_active, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, false, $6, true, now(), now())`,
          [churchId, w.daily ? 'DAILY' : 'WEEK', w.name.slice(0, 120), w.time.slice(0, 80), w.place?.slice(0, 200) ?? null, order++],
        );
        existing.push({ name: w.name, time: w.time });
        inserted += 1;
      }
      return inserted;
    });
  }
}
