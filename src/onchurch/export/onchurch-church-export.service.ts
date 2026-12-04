import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { once } from 'events';
import { Response } from 'express';
import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from 'fflate';
import { AwsS3Service } from '@/aws/s3/aws-s3.service';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import {
  EXPORT_TABLES,
  ExportRow,
  buildExportCsv,
  collectFileUrls,
  fileZipPath,
  s3KeyOfUrl,
  signExportTicket,
  verifyExportTicket,
} from '@/onchurch/export/church-export';
import { OnchurchExportForbidden, OnchurchExportTicketInvalid } from '@/onchurch/export/onchurch-church-export.exception';

const FILE_CONCURRENCY = 4;

function ticketSecret(): string {
  const key = process.env['JWT_TOKEN_KEY'];
  if (!key) throw new Error('JWT_TOKEN_KEY is not set');
  return key;
}

function kstStamp(now = new Date()): string {
  const k = new Date(now.getTime() + 9 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}`;
}

@Injectable()
export class OnchurchChurchExportService {
  private readonly logger = new Logger('OnchurchChurchExport');

  constructor(
    private readonly dataSource: DataSource,
    private readonly managerResolver: OnchurchChurchManagerResolver,
    private readonly s3: AwsS3Service,
  ) {}

  /** 교회 대표(소유자) 계정만 — 성도 개인정보가 통째로 나가는 기능이라 공동 관리자에게는 열지 않는다. */
  private async resolveOwnedChurch(userId: number) {
    const church = await this.managerResolver.resolveManagedChurch(userId);
    if (!church || church.ownerId !== userId) throw new OnchurchExportForbidden();
    return church;
  }

  async issueTicket(userId: number): Promise<string> {
    const church = await this.resolveOwnedChurch(userId);
    return signExportTicket({ churchId: church.id, userId }, ticketSecret());
  }

  async stream(ticket: string, res: Response): Promise<void> {
    const claim = verifyExportTicket(ticket, ticketSecret());
    if (!claim) throw new OnchurchExportTicketInvalid();
    const church = await this.resolveOwnedChurch(claim.userId);
    if (church.id !== claim.churchId) throw new OnchurchExportForbidden();

    // 표를 먼저 다 읽는다 — 여기서 실패하면 아직 응답을 시작하지 않았으므로 오류로 돌려줄 수 있다.
    const tables: { name: string; rows: ExportRow[] }[] = [];
    for (const table of EXPORT_TABLES) {
      tables.push({ name: table.name, rows: await this.dataSource.query(table.sql, [church.id]) });
    }

    const usedPaths = new Set<string>();
    const files: { url: string; path: string }[] = [];
    const seen = new Set<string>();
    for (const t of tables) {
      for (const url of collectFileUrls(t.rows)) {
        if (seen.has(url) || !s3KeyOfUrl(url)) continue;
        seen.add(url);
        files.push({ url, path: fileZipPath(t.name, url, usedPaths) });
      }
    }

    const stamp = kstStamp();
    const zipName = `${church.name}_자료_${stamp}.zip`;
    res.status(200);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `attachment; filename="church-export-${stamp}.zip"; filename*=UTF-8''${encodeURIComponent(zipName)}`);

    let needDrain = false;
    let failed: Error | null = null;
    const zip = new Zip((err, chunk, final) => {
      if (err) {
        failed = err;
        return;
      }
      if (!res.write(Buffer.from(chunk))) needDrain = true;
      if (final) res.end();
    });
    const drain = async () => {
      if (!needDrain) return;
      needDrain = false;
      // 받는 쪽이 연결을 끊으면 drain 이 오지 않으므로 close 도 함께 기다린다.
      await Promise.race([once(res, 'drain'), once(res, 'close')]);
    };
    const addText = async (path: string, text: string) => {
      const entry = new ZipDeflate(path, { level: 6 });
      zip.add(entry);
      entry.push(strToU8(text), true);
      await drain();
    };

    let aborted = false;
    res.on('close', () => {
      if (!res.writableFinished) aborted = true;
    });

    try {
      await addText('읽어주세요.txt', this.readme(church.name, stamp, tables, files.length));
      for (const [i, t] of tables.entries()) {
        await addText(`표/${String(i + 1).padStart(2, '0')} ${t.name}.csv`, buildExportCsv(t.rows));
      }

      // 첨부 파일: 몇 개씩 미리 받아 두고 순서대로 ZIP 에 넣는다(사진은 이미 압축돼 있어 그대로 담는다).
      const results: { url: string; path: string; ok: boolean; bytes: number }[] = [];
      const load = (f: { url: string }) =>
        this.s3.readObject(s3KeyOfUrl(f.url)!).then(
          data => data,
          () => null,
        );
      const pending = files.slice(0, FILE_CONCURRENCY).map(load);
      for (let i = 0; i < files.length && !aborted; i++) {
        const data = await pending[i];
        if (i + FILE_CONCURRENCY < files.length) pending.push(load(files[i + FILE_CONCURRENCY]));
        results.push({ ...files[i], ok: !!data, bytes: data?.length ?? 0 });
        if (!data) continue;
        const entry = new ZipPassThrough(files[i].path);
        zip.add(entry);
        entry.push(data, true);
        await drain();
      }
      if (aborted) return;

      const list = results.map(r => ({ path: r.path, url: r.url, status: r.ok ? '포함' : '받지 못함', bytes: r.bytes }));
      await addText('첨부파일 목록.csv', buildExportCsv(list));
      zip.end();
      if (failed) throw failed;

      const missing = results.filter(r => !r.ok).length;
      const total = results.reduce((s, r) => s + r.bytes, 0);
      this.logger.log(`church=${church.id} user=${claim.userId} tables=${tables.length} files=${results.length} missing=${missing} bytes=${total}`);
    } catch (err) {
      this.logger.error(`church=${church.id} export failed: ${(err as Error).message}`);
      res.destroy(err as Error);
    }
  }

  private readme(churchName: string, stamp: string, tables: { name: string; rows: ExportRow[] }[], fileCount: number): string {
    const lines = [
      `${churchName} 자료 (${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6)} 내려받음)`,
      '',
      '이 파일에는 온교회에 등록된 우리 교회 자료가 모두 들어 있습니다.',
      '성도 개인정보가 포함되어 있으니 안전한 곳에 보관하시고 외부에 공유하지 마세요.',
      '',
      '■ 표 폴더 — 엑셀에서 바로 열 수 있는 CSV 파일',
      ...tables.map((t, i) => `  ${String(i + 1).padStart(2, '0')} ${t.name}: ${t.rows.length}건`),
      '',
      `■ 첨부파일 폴더 — 사진·주보·파일 원본 ${fileCount}개 (항목별 폴더)`,
      '  어느 주소의 파일이 어디에 저장됐는지는 「첨부파일 목록.csv」에 있습니다.',
      '',
      '문의: 온교회 카카오톡 채널 http://pf.kakao.com/_slJXX/chat',
    ];
    return `﻿${lines.join('\r\n')}\r\n`;
  }
}
