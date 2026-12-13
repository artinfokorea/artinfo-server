import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FinanceEntryInput, FinanceKind, ReportCell } from '@/onchurch/finance/finance-entry';

export type FinanceEntryRow = FinanceEntryInput & { id: number; createdAt: Date; updatedAt: Date };
export type FinanceCategoryRow = { id: number; kind: FinanceKind; name: string; sortOrder: number };
export type FinanceGiverRow = { person: string; saintId: number | null; total: number; count: number };
export type FinanceCategoryTotal = { kind: FinanceKind; category: string; total: number };

const ENTRY_COLUMNS = `id, kind, entry_date AS date, category, amount::float8 AS amount, person, saint_id AS "saintId", method, memo,
  created_at AS "createdAt", updated_at AS "updatedAt"`;

/** 교회 재정 장부. synchronize:false 라 기동 시 멱등 DDL 로 테이블을 보장한다. */
@Injectable()
export class OnchurchFinanceRepository implements OnModuleInit {
  private readonly logger = new Logger(OnchurchFinanceRepository.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureSchema();
    } catch (e) {
      this.logger.error(`온교회 재정 테이블 준비 실패: ${(e as Error).message}`);
    }
  }

  async ensureSchema(): Promise<void> {
    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS onchurch_finance_entries (
        id SERIAL PRIMARY KEY,
        church_id INTEGER NOT NULL,
        kind VARCHAR(10) NOT NULL,
        entry_date VARCHAR(10) NOT NULL,
        category VARCHAR(40) NOT NULL,
        amount BIGINT NOT NULL,
        person VARCHAR(80),
        saint_id INTEGER,
        method VARCHAR(10),
        memo VARCHAR(500),
        created_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        deleted_at TIMESTAMPTZ
      )`);
    await this.dataSource.query(
      `CREATE INDEX IF NOT EXISTS idx_onchurch_finance_entries_church_date ON onchurch_finance_entries (church_id, entry_date) WHERE deleted_at IS NULL`,
    );
    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS onchurch_finance_categories (
        id SERIAL PRIMARY KEY,
        church_id INTEGER NOT NULL,
        kind VARCHAR(10) NOT NULL,
        name VARCHAR(40) NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (church_id, kind, name)
      )`);
    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS onchurch_finance_settings (
        church_id INTEGER PRIMARY KEY,
        opening_balance BIGINT NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    // 교회 대표가 재정 장부를 보도록 지정한 사람(대표 본인은 늘 볼 수 있어 넣지 않는다)
    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS onchurch_finance_viewers (
        church_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (church_id, user_id)
      )`);
  }

  // ── 장부 ─────────────────────────────────────────

  async listEntries(churchId: number, from: string, to: string): Promise<FinanceEntryRow[]> {
    return this.dataSource.query(
      `SELECT ${ENTRY_COLUMNS} FROM onchurch_finance_entries
        WHERE church_id = $1 AND deleted_at IS NULL AND entry_date >= $2 AND entry_date < $3
        ORDER BY entry_date DESC, id DESC`,
      [churchId, from, to],
    );
  }

  /** before 이전(그날 제외)까지 쌓인 수입-지출 */
  async balanceBefore(churchId: number, before: string): Promise<number> {
    const rows: { sum: number }[] = await this.dataSource.query(
      `SELECT COALESCE(SUM(CASE WHEN kind = 'income' THEN amount ELSE -amount END), 0)::float8 AS sum
         FROM onchurch_finance_entries WHERE church_id = $1 AND deleted_at IS NULL AND entry_date < $2`,
      [churchId, before],
    );
    return Number(rows[0]?.sum ?? 0);
  }

  async insertEntries(churchId: number, userId: number, entries: FinanceEntryInput[]): Promise<FinanceEntryRow[]> {
    if (entries.length === 0) return [];
    const values: unknown[] = [];
    const tuples = entries.map((e, i) => {
      const o = i * 10;
      values.push(churchId, e.kind, e.date, e.category, e.amount, e.person, e.saintId, e.method, e.memo, userId);
      return `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, $${o + 6}, $${o + 7}, $${o + 8}, $${o + 9}, $${o + 10})`;
    });
    return this.dataSource.query(
      `INSERT INTO onchurch_finance_entries (church_id, kind, entry_date, category, amount, person, saint_id, method, memo, created_by)
       VALUES ${tuples.join(', ')} RETURNING ${ENTRY_COLUMNS}`,
      values,
    );
  }

  async updateEntry(churchId: number, id: number, e: FinanceEntryInput): Promise<FinanceEntryRow | null> {
    const rows: FinanceEntryRow[] = await this.dataSource.query(
      `UPDATE onchurch_finance_entries
          SET kind = $3, entry_date = $4, category = $5, amount = $6, person = $7, saint_id = $8, method = $9, memo = $10, updated_at = now()
        WHERE id = $1 AND church_id = $2 AND deleted_at IS NULL
        RETURNING ${ENTRY_COLUMNS}`,
      [id, churchId, e.kind, e.date, e.category, e.amount, e.person, e.saintId, e.method, e.memo],
    );
    return (Array.isArray(rows[0]) ? (rows[0] as FinanceEntryRow[])[0] : rows[0]) ?? null;
  }

  async deleteEntry(churchId: number, id: number): Promise<boolean> {
    const rows: unknown[] = await this.dataSource.query(
      `UPDATE onchurch_finance_entries SET deleted_at = now() WHERE id = $1 AND church_id = $2 AND deleted_at IS NULL RETURNING id`,
      [id, churchId],
    );
    // UPDATE … RETURNING 은 [행들, 바뀐 수] 로 오기도 한다.
    const n = Array.isArray(rows?.[0]) ? (rows[0] as unknown[]).length : Array.isArray(rows) ? rows.length : 0;
    return n > 0;
  }

  // ── 보고 ─────────────────────────────────────────

  async monthlyTotals(churchId: number, year: number): Promise<ReportCell[]> {
    return this.dataSource.query(
      `SELECT kind, category, substring(entry_date, 6, 2)::int AS month, SUM(amount)::float8 AS total
         FROM onchurch_finance_entries
        WHERE church_id = $1 AND deleted_at IS NULL AND entry_date >= $2 AND entry_date < $3
        GROUP BY kind, category, month`,
      [churchId, `${year}-01-01`, `${year + 1}-01-01`],
    );
  }

  async categoryTotals(churchId: number, from: string, to: string): Promise<FinanceCategoryTotal[]> {
    return this.dataSource.query(
      `SELECT kind, category, SUM(amount)::float8 AS total
         FROM onchurch_finance_entries
        WHERE church_id = $1 AND deleted_at IS NULL AND entry_date >= $2 AND entry_date < $3
        GROUP BY kind, category ORDER BY total DESC`,
      [churchId, from, to],
    );
  }

  /** 헌금자별 연간 합계(기부금 영수증용). 성도와 연결된 줄은 성도 기준으로, 아니면 이름 기준으로 묶는다. */
  async giverTotals(churchId: number, year: number): Promise<FinanceGiverRow[]> {
    return this.dataSource.query(
      `SELECT MAX(person) AS person, saint_id AS "saintId", SUM(amount)::float8 AS total, COUNT(*)::int AS count
         FROM onchurch_finance_entries
        WHERE church_id = $1 AND deleted_at IS NULL AND kind = 'income' AND person IS NOT NULL
          AND entry_date >= $2 AND entry_date < $3
        GROUP BY saint_id, CASE WHEN saint_id IS NULL THEN person END
        ORDER BY total DESC`,
      [churchId, `${year}-01-01`, `${year + 1}-01-01`],
    );
  }

  // ── 항목 ─────────────────────────────────────────

  async listCategories(churchId: number): Promise<FinanceCategoryRow[]> {
    return this.dataSource.query(
      `SELECT id, kind, name, sort_order AS "sortOrder" FROM onchurch_finance_categories
        WHERE church_id = $1 ORDER BY kind, sort_order, id`,
      [churchId],
    );
  }

  async insertCategories(churchId: number, items: { kind: FinanceKind; name: string; sortOrder: number }[]): Promise<void> {
    if (items.length === 0) return;
    const values: unknown[] = [];
    const tuples = items.map((c, i) => {
      values.push(churchId, c.kind, c.name, c.sortOrder);
      return `($${i * 4 + 1}, $${i * 4 + 2}, $${i * 4 + 3}, $${i * 4 + 4})`;
    });
    await this.dataSource.query(
      `INSERT INTO onchurch_finance_categories (church_id, kind, name, sort_order) VALUES ${tuples.join(', ')}
       ON CONFLICT (church_id, kind, name) DO NOTHING`,
      values,
    );
  }

  async deleteCategory(churchId: number, id: number): Promise<void> {
    await this.dataSource.query(`DELETE FROM onchurch_finance_categories WHERE id = $1 AND church_id = $2`, [id, churchId]);
  }

  // ── 설정 ─────────────────────────────────────────

  async listViewerIds(churchId: number): Promise<number[]> {
    const rows: { user_id: number }[] = await this.dataSource.query(`SELECT user_id FROM onchurch_finance_viewers WHERE church_id = $1 ORDER BY user_id`, [
      churchId,
    ]);
    return rows.map(r => Number(r.user_id));
  }

  async isViewer(churchId: number, userId: number): Promise<boolean> {
    const rows: unknown[] = await this.dataSource.query(`SELECT 1 FROM onchurch_finance_viewers WHERE church_id = $1 AND user_id = $2`, [churchId, userId]);
    return rows.length > 0;
  }

  async setViewers(churchId: number, userIds: number[]): Promise<void> {
    await this.dataSource.transaction(async m => {
      await m.query(`DELETE FROM onchurch_finance_viewers WHERE church_id = $1`, [churchId]);
      if (userIds.length > 0) {
        await m.query(`INSERT INTO onchurch_finance_viewers (church_id, user_id) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING`, [churchId, userIds]);
      }
    });
  }

  async getOpeningBalance(churchId: number): Promise<number> {
    const rows: { v: number }[] = await this.dataSource.query(`SELECT opening_balance::float8 AS v FROM onchurch_finance_settings WHERE church_id = $1`, [
      churchId,
    ]);
    return Number(rows[0]?.v ?? 0);
  }

  async setOpeningBalance(churchId: number, value: number): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO onchurch_finance_settings (church_id, opening_balance) VALUES ($1, $2)
       ON CONFLICT (church_id) DO UPDATE SET opening_balance = EXCLUDED.opening_balance, updated_at = now()`,
      [churchId, value],
    );
  }
}
