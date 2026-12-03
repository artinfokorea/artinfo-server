import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BibleRange, BibleVerse } from '@/onchurch/worship-ppt/bible-text';

const CHUNK = 2000;

/** 예배 PPT 성경 본문. 한 번역본만 둔다. 저작권이 있는 본문이라 전체를 내보내는 조회는 만들지 않는다. */
@Injectable()
export class OnchurchBibleRepository implements OnModuleInit {
  private readonly logger = new Logger(OnchurchBibleRepository.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS onchurch_bible_verses (
          book SMALLINT NOT NULL,
          chapter SMALLINT NOT NULL,
          verse_from SMALLINT NOT NULL,
          verse_to SMALLINT NOT NULL,
          version VARCHAR(20) NOT NULL,
          body TEXT NOT NULL,
          PRIMARY KEY (book, chapter, verse_from)
        )`);
    } catch (e) {
      this.logger.error(`onchurch_bible_verses 준비 실패: ${(e as Error).message}`);
    }
  }

  async status(): Promise<{ version: string | null; count: number }> {
    const rows: { version: string | null; count: number }[] = await this.dataSource.query(
      `SELECT min(version) AS version, count(*)::int AS count FROM onchurch_bible_verses`,
    );
    return { version: rows[0]?.version ?? null, count: Number(rows[0]?.count ?? 0) };
  }

  async findChapters(range: BibleRange): Promise<BibleVerse[]> {
    return this.dataSource.query(
      `SELECT book, chapter, verse_from AS "from", verse_to AS "to", body AS text
         FROM onchurch_bible_verses
        WHERE book = $1 AND chapter BETWEEN $2 AND $3
        ORDER BY chapter, verse_from`,
      [range.book, range.fromChapter, range.toChapter],
    );
  }

  /** 중간에 실패하면 기존 본문이 그대로 남는다. */
  async replaceAll(version: string, verses: BibleVerse[]): Promise<void> {
    await this.dataSource.transaction(async m => {
      await m.query(`DELETE FROM onchurch_bible_verses`);
      for (let i = 0; i < verses.length; i += CHUNK) {
        await m.query(
          `INSERT INTO onchurch_bible_verses (book, chapter, verse_from, verse_to, version, body)
           SELECT x.book, x.chapter, x."from", x."to", $2, x.text
             FROM jsonb_to_recordset($1::jsonb) AS x(book int, chapter int, "from" int, "to" int, text text)`,
          [JSON.stringify(verses.slice(i, i + CHUNK)), version],
        );
      }
    });
  }

  async clear(): Promise<void> {
    await this.dataSource.query(`DELETE FROM onchurch_bible_verses`);
  }
}
