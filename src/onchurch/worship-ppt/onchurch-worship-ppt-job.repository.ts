import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';

export type WorshipPptJobStatus = 'pending' | 'processing' | 'done' | 'failed';

/** 만든 PPT 한 개(주보에 예배가 여럿이면 예배마다 하나) */
/** deckKey: 웹 편집기용 슬라이드 데이터(JSON). 편집 기능 전에 만든 파일에는 없다. */
/** deckRev/pptxRev: 웹에서 저장한 횟수와 .pptx 가 따라잡은 횟수. 다르면 .pptx 를 다시 만들어야 한다. */
export type WorshipPptJobFile = { name: string; key: string; slides: number; deckKey?: string; deckRev?: number; pptxRev?: number };

// 이번 달은 한국 시간 기준
const THIS_MONTH = `job.created_at >= (date_trunc('month', statement_timestamp() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul')`;
// 서버가 다시 켜지는 등으로 끝나지 못한 작업(작업 화면과 같은 20분 기준)은 실패로 센다.
const FAILED = `(job.status = 'failed' OR (job.status IN ('pending', 'processing') AND job.updated_at < now() - interval '20 minutes'))`;
const WORKING = `(job.status IN ('pending', 'processing') AND job.updated_at >= now() - interval '20 minutes')`;

// 주보 한 번 올림 = PPT 작업 하나. 교회가 목록에서 지운 작업도 센다.
const SUMMARY_QUERY = `
  SELECT job.church_id AS "churchId",
    church.name AS "churchName",
    church.slug AS "slug",
    COALESCE(owner.is_test, false) AS "isTest",
    (count(*) FILTER (WHERE ${THIS_MONTH}))::int AS "uploadsThisMonth",
    (count(*) FILTER (WHERE ${THIS_MONTH} AND job.status = 'done'))::int AS "doneThisMonth",
    (count(*) FILTER (WHERE ${THIS_MONTH} AND ${FAILED}))::int AS "failedThisMonth",
    (count(*) FILTER (WHERE ${WORKING}))::int AS "working",
    (COALESCE(sum(jsonb_array_length(job.files)) FILTER (WHERE ${THIS_MONTH} AND job.status = 'done'), 0))::int AS "filesThisMonth",
    count(*)::int AS "uploadsTotal",
    (count(*) FILTER (WHERE job.status = 'done'))::int AS "doneTotal",
    (count(*) FILTER (WHERE ${FAILED}))::int AS "failedTotal",
    (COALESCE(sum(jsonb_array_length(job.files)) FILTER (WHERE job.status = 'done'), 0))::int AS "filesTotal",
    max(job.created_at) AS "lastUsedAt"
  FROM onchurch_worship_ppt_jobs job
  LEFT JOIN onchurch_churches church ON church.id = job.church_id
  LEFT JOIN onchurch_users owner ON owner.id = church.owner_id
  GROUP BY job.church_id, church.name, church.slug, owner.is_test
  ORDER BY "lastUsedAt" DESC`;

export type WorshipPptUsageRow = {
  churchId: number;
  // 교회가 DB 에서 지워졌으면 null
  churchName: string | null;
  slug: string | null;
  isTest: boolean;
  uploadsThisMonth: number;
  doneThisMonth: number;
  failedThisMonth: number;
  working: number;
  filesThisMonth: number;
  uploadsTotal: number;
  doneTotal: number;
  failedTotal: number;
  filesTotal: number;
  lastUsedAt: Date;
};

export type WorshipPptFailureRow = {
  jobId: number;
  churchId: number;
  churchName: string | null;
  bulletinName: string;
  error: string | null;
  createdAt: Date;
};

export type WorshipPptJobRow = {
  id: number;
  churchId: number;
  userId: number;
  status: WorshipPptJobStatus;
  bulletinName: string;
  bulletinKey: string | null;
  templateId: string;
  colors: { main: string; point: string };
  files: WorshipPptJobFile[];
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type WorshipPptJobRowWithDeleted = WorshipPptJobRow & { deletedAt: Date | null };

const COLUMNS = `id, church_id AS "churchId", user_id AS "userId", status, bulletin_name AS "bulletinName", bulletin_key AS "bulletinKey",
  template_id AS "templateId", colors, files, error, created_at AS "createdAt", updated_at AS "updatedAt"`;

/** 주보 → PPT 서버 작업. 화면을 닫아도 작업이 이어지고, 교회의 '만든 PPT' 목록이 된다. */
@Injectable()
export class OnchurchWorshipPptJobRepository implements OnModuleInit {
  private readonly logger = new Logger(OnchurchWorshipPptJobRepository.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS onchurch_worship_ppt_jobs (
          id SERIAL PRIMARY KEY,
          church_id INTEGER NOT NULL,
          user_id INTEGER NOT NULL,
          status VARCHAR(20) NOT NULL DEFAULT 'pending',
          bulletin_name VARCHAR(255) NOT NULL,
          bulletin_key VARCHAR(500),
          template_id VARCHAR(40) NOT NULL,
          colors JSONB NOT NULL,
          files JSONB NOT NULL DEFAULT '[]'::jsonb,
          error TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`);
      // 교회가 지워도 마스터 사용 현황에는 남긴다(onchurch-worship-ppt-jobs-deleted-at.ddl.sql)
      await this.dataSource.query(`ALTER TABLE onchurch_worship_ppt_jobs ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`);
      await this.dataSource.query(
        `CREATE INDEX IF NOT EXISTS idx_onchurch_worship_ppt_jobs_church_created ON onchurch_worship_ppt_jobs (church_id, created_at DESC)`,
      );
    } catch (e) {
      this.logger.error(`onchurch_worship_ppt_jobs 준비 실패: ${(e as Error).message}`);
    }
  }

  async create(job: {
    churchId: number;
    userId: number;
    bulletinName: string;
    templateId: string;
    colors: { main: string; point: string };
  }): Promise<WorshipPptJobRow> {
    const rows: WorshipPptJobRow[] = await this.dataSource.query(
      `INSERT INTO onchurch_worship_ppt_jobs (church_id, user_id, bulletin_name, template_id, colors)
       VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING ${COLUMNS}`,
      [job.churchId, job.userId, job.bulletinName, job.templateId, JSON.stringify(job.colors)],
    );
    return rows[0];
  }

  async findById(id: number): Promise<WorshipPptJobRow | null> {
    const rows: WorshipPptJobRow[] = await this.dataSource.query(`SELECT ${COLUMNS} FROM onchurch_worship_ppt_jobs WHERE id = $1 AND deleted_at IS NULL`, [id]);
    return rows[0] ?? null;
  }

  async listByChurch(churchId: number, limit: number): Promise<WorshipPptJobRow[]> {
    return this.dataSource.query(
      `SELECT ${COLUMNS} FROM onchurch_worship_ppt_jobs WHERE church_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT $2`,
      [churchId, limit],
    );
  }

  /** 마스터: 교회가 지운 작업까지 포함한 목록 */
  async listByChurchForMaster(churchId: number, limit: number): Promise<WorshipPptJobRowWithDeleted[]> {
    return this.dataSource.query(
      `SELECT ${COLUMNS}, deleted_at AS "deletedAt" FROM onchurch_worship_ppt_jobs WHERE church_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [churchId, limit],
    );
  }

  async update(
    id: number,
    patch: { status?: WorshipPptJobStatus; bulletinKey?: string | null; files?: WorshipPptJobFile[]; error?: string | null },
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE onchurch_worship_ppt_jobs SET
         status = COALESCE($2, status),
         bulletin_key = CASE WHEN $3::boolean THEN $4 ELSE bulletin_key END,
         files = COALESCE($5::jsonb, files),
         error = CASE WHEN $6::boolean THEN $7 ELSE error END,
         updated_at = now()
       WHERE id = $1`,
      [
        id,
        patch.status ?? null,
        'bulletinKey' in patch,
        patch.bulletinKey ?? null,
        patch.files ? JSON.stringify(patch.files) : null,
        'error' in patch,
        patch.error ?? null,
      ],
    );
  }

  /** 파일 하나의 값만 바꾼다(다른 저장과 겹쳐도 서로 덮어쓰지 않게 DB 에서 합친다). */
  async patchFile(id: number, index: number, patch: Partial<WorshipPptJobFile>): Promise<void> {
    await this.dataSource.query(
      `UPDATE onchurch_worship_ppt_jobs SET files = jsonb_set(files, ARRAY[$2::text], (files->$2::int) || $3::jsonb), updated_at = now()
       WHERE id = $1 AND jsonb_array_length(files) > $2::int`,
      [id, index, JSON.stringify(patch)],
    );
  }

  /** 마스터 현황: 교회별 주보 올림·완성·실패 */
  async summarize(): Promise<WorshipPptUsageRow[]> {
    return this.dataSource.query(SUMMARY_QUERY);
  }

  /** 마스터 현황: 최근에 만들지 못한 작업(교회가 지운 작업 포함) */
  async listRecentFailed(limit: number): Promise<WorshipPptFailureRow[]> {
    return this.dataSource.query(
      `SELECT job.id AS "jobId", job.church_id AS "churchId", church.name AS "churchName", job.bulletin_name AS "bulletinName",
         COALESCE(job.error, '20분 안에 끝나지 못함') AS error, job.created_at AS "createdAt"
       FROM onchurch_worship_ppt_jobs job
       LEFT JOIN onchurch_churches church ON church.id = job.church_id
       WHERE ${FAILED}
       ORDER BY job.created_at DESC LIMIT $1`,
      [limit],
    );
  }

  async delete(id: number): Promise<void> {
    // 파일은 지우고 기록만 남긴다(마스터 사용 현황).
    await this.dataSource.query(`UPDATE onchurch_worship_ppt_jobs SET deleted_at = now(), updated_at = now() WHERE id = $1`, [id]);
  }
}
