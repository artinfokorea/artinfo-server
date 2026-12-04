import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Holy365Passage, Holy365QtContent, Holy365QtVerse } from '@/holy365/qt/domain/holy365-qt';

export interface Holy365QtRow extends Holy365Passage, Holy365QtContent {
  id: number;
  userId: number;
  versionCode: string;
  chapterTo: number;
  verses: Holy365QtVerse[];
  answers: string[];
  reflection: string;
  images: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface Holy365QtCreator extends Holy365Passage, Holy365QtContent {
  userId: number;
  versionCode: string;
  chapterTo: number;
  verses: Holy365QtVerse[];
}

const COLUMNS = `id, user_id AS "userId", version_code AS "versionCode", book::int AS book, chapter::int AS chapter,
  verse_from::int AS "verseFrom", COALESCE(chapter_to, chapter)::int AS "chapterTo", verse_to::int AS "verseTo", verses, title, commentary, questions, answers, reflection, images,
  created_at AS "createdAt", updated_at AS "updatedAt"`;

@Injectable()
export class Holy365QtRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async create(creator: Holy365QtCreator): Promise<Holy365QtRow> {
    const [row] = await this.dataSource.query(
      `INSERT INTO holy365_qts (user_id, version_code, book, chapter, verse_from, verse_to, verses, title, commentary, questions, answers, chapter_to)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10::jsonb, $11::jsonb, $12)
       RETURNING ${COLUMNS}`,
      [
        creator.userId,
        creator.versionCode,
        creator.book,
        creator.chapter,
        creator.verseFrom,
        creator.verseTo,
        JSON.stringify(creator.verses),
        creator.title,
        creator.commentary,
        JSON.stringify(creator.questions),
        JSON.stringify(creator.questions.map(() => '')),
        creator.chapterTo,
      ],
    );
    return row;
  }

  async findMine(userId: number, id: number): Promise<Holy365QtRow | null> {
    const [row] = await this.dataSource.query(`SELECT ${COLUMNS} FROM holy365_qts WHERE id = $1 AND user_id = $2`, [id, userId]);
    return row ?? null;
  }

  /** 목록 — 본문 · 해설은 빼고 가볍게 (최근 순) */
  list(userId: number, limit: number, before?: number): Promise<Holy365QtRow[]> {
    return this.dataSource.query(`SELECT ${COLUMNS} FROM holy365_qts WHERE user_id = $1 AND ($2::int IS NULL OR id < $2) ORDER BY id DESC LIMIT $3`, [
      userId,
      before ?? null,
      limit,
    ]);
  }

  async latest(userId: number): Promise<Holy365QtRow | null> {
    return (await this.list(userId, 1))[0] ?? null;
  }

  async countSince(userId: number, sinceUtc: string): Promise<number> {
    const [row] = await this.dataSource.query(`SELECT count(*)::int AS count FROM holy365_qts WHERE user_id = $1 AND created_at >= $2`, [userId, sinceUtc]);
    return row?.count ?? 0;
  }

  async saveAnswers(userId: number, id: number, answers: string[], reflection: string, images: string[]): Promise<void> {
    await this.dataSource.query(
      `UPDATE holy365_qts SET answers = $3::jsonb, reflection = $4, images = $5::jsonb, updated_at = now() WHERE id = $1 AND user_id = $2`,
      [id, userId, JSON.stringify(answers), reflection, JSON.stringify(images)],
    );
  }

  async delete(userId: number, id: number): Promise<void> {
    await this.dataSource.query(`DELETE FROM holy365_qts WHERE id = $1 AND user_id = $2`, [id, userId]);
  }
}
