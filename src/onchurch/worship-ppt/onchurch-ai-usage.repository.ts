import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** 교회별 AI 기능 사용 기록(하루 사용 횟수 제한용). */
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

  async record(churchId: number, userId: number, kind: string): Promise<void> {
    await this.dataSource.query(`INSERT INTO onchurch_ai_usages (church_id, user_id, kind) VALUES ($1, $2, $3)`, [churchId, userId, kind]);
  }
}
