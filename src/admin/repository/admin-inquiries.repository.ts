import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface AdminInquiryRow {
  id: number;
  title: string;
  email: string;
  createdAt: Date;
}

export interface AdminInquiryDetailRow extends AdminInquiryRow {
  contents: string;
}

/** 문의 조회 — 목록(최신순)·단건 */
@Injectable()
export class AdminInquiriesRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findPage(page: number, size: number): Promise<{ total: number; rows: AdminInquiryRow[] }> {
    const [{ total }] = await this.dataSource.query(`SELECT count(*)::int AS total FROM inquiries`);
    const rows: AdminInquiryRow[] = await this.dataSource.query(
      `SELECT id, title, email, created_at AS "createdAt" FROM inquiries ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2`,
      [size, (page - 1) * size],
    );
    return { total, rows };
  }

  async findById(id: number): Promise<AdminInquiryDetailRow | null> {
    const rows: AdminInquiryDetailRow[] = await this.dataSource.query(
      `SELECT id, title, email, contents, created_at AS "createdAt" FROM inquiries WHERE id = $1`,
      [id],
    );
    return rows[0] ?? null;
  }
}
