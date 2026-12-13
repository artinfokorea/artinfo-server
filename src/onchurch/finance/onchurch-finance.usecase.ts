import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import {
  buildReportRows,
  DEFAULT_CATEGORIES,
  FinanceEntryInput,
  FinanceInputError,
  FinanceKind,
  isFinanceKind,
  MAX_AMOUNT,
  MAX_BULK,
  monthRange,
  parseEntryInput,
  parseYear,
  ReportRow,
} from '@/onchurch/finance/finance-entry';
import {
  FinanceCategoryRow,
  FinanceCategoryTotal,
  FinanceEntryRow,
  FinanceGiverRow,
  OnchurchFinanceRepository,
} from '@/onchurch/finance/onchurch-finance.repository';

export type FinanceCategories = Record<FinanceKind, { id: number; name: string }[]>;

export type FinanceLedgerView = {
  month: string;
  openingBalance: number;
  /** 이 달 1일 기준 잔액(처음 잔액 + 지난 달까지 수입 − 지출) */
  carryOver: number;
  entries: FinanceEntryRow[];
  categories: FinanceCategories;
};

export type FinanceReportView = {
  year: number;
  /** 그해 1월 1일 기준 잔액 */
  carryIn: number;
  rows: ReportRow[];
};

export type FinanceAccessView = { canView: boolean; isOwner: boolean; viewerIds: number[] };

const MAX_VIEWERS = 50;

/** 화면에서 온 잘못된 값은 400 으로 */
function guard<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof FinanceInputError) throw new BadRequestException(e.message);
    throw e;
  }
}

@Injectable()
export class OnchurchFinanceUseCase {
  constructor(
    private readonly repo: OnchurchFinanceRepository,
    private readonly managerResolver: OnchurchChurchManagerResolver,
  ) {}

  /** 교회 대표는 늘, 다른 관리자는 대표가 지정했을 때만 재정 장부를 본다 */
  private async churchId(userId: number): Promise<number> {
    const church = await this.managerResolver.resolveManagedChurch(userId);
    if (!church) throw new ForbiddenException('교회 관리자만 재정 장부를 볼 수 있어요.');
    if (church.ownerId !== userId && !(await this.repo.isViewer(church.id, userId))) {
      throw new ForbiddenException('재정 관리는 교회 대표가 지정한 사람만 볼 수 있어요.');
    }
    return church.id;
  }

  /** 화면이 재정 메뉴를 보일지, 대표라면 지금 지정된 사람까지 */
  async access(userId: number): Promise<FinanceAccessView> {
    const church = await this.managerResolver.resolveManagedChurch(userId);
    if (!church) return { canView: false, isOwner: false, viewerIds: [] };
    if (church.ownerId === userId) return { canView: true, isOwner: true, viewerIds: await this.repo.listViewerIds(church.id) };
    return { canView: await this.repo.isViewer(church.id, userId), isOwner: false, viewerIds: [] };
  }

  /** 볼 수 있는 사람을 통째로 바꾼다(대표만). 이 교회 관리자가 아닌 번호는 넣어 둬도 아무 권한이 생기지 않는다. */
  async setViewers(userId: number, raw: unknown): Promise<FinanceAccessView> {
    const church = await this.managerResolver.resolveManagedChurch(userId);
    if (!church || church.ownerId !== userId) throw new ForbiddenException('재정 관리를 볼 사람은 교회 대표만 정할 수 있어요.');
    if (!Array.isArray(raw) || raw.length > MAX_VIEWERS || !raw.every(v => Number.isInteger(v) && v > 0)) {
      throw new BadRequestException('볼 수 있는 사람 목록이 올바르지 않아요.');
    }
    const ids = [...new Set(raw as number[])].filter(id => id !== church.ownerId);
    await this.repo.setViewers(church.id, ids);
    return { canView: true, isOwner: true, viewerIds: ids.sort((a, b) => a - b) };
  }

  /** 항목이 하나도 없는 교회는 기본 항목을 넣어 준다 */
  private async categories(churchId: number): Promise<FinanceCategories> {
    let rows = await this.repo.listCategories(churchId);
    if (rows.length === 0) {
      await this.repo.insertCategories(churchId, [
        ...DEFAULT_CATEGORIES.income.map((name, i) => ({ kind: 'income' as const, name, sortOrder: i })),
        ...DEFAULT_CATEGORIES.expense.map((name, i) => ({ kind: 'expense' as const, name, sortOrder: i })),
      ]);
      rows = await this.repo.listCategories(churchId);
    }
    return groupCategories(rows);
  }

  /** 장부에 처음 쓴 항목 이름은 항목 목록 끝에 더한다(다음부터 고를 수 있게) */
  private async rememberCategories(churchId: number, entries: FinanceEntryInput[]): Promise<void> {
    const current = await this.categories(churchId);
    const add: { kind: FinanceKind; name: string; sortOrder: number }[] = [];
    for (const kind of ['income', 'expense'] as const) {
      const names = new Set(current[kind].map(c => c.name));
      let next = current[kind].length;
      for (const e of entries) {
        if (e.kind !== kind || names.has(e.category)) continue;
        names.add(e.category);
        add.push({ kind, name: e.category, sortOrder: next++ });
      }
    }
    await this.repo.insertCategories(churchId, add);
  }

  async ledger(userId: number, month: string): Promise<FinanceLedgerView> {
    const { from, to } = guard(() => monthRange(month));
    const churchId = await this.churchId(userId);
    const [categories, openingBalance, before, entries] = await Promise.all([
      this.categories(churchId),
      this.repo.getOpeningBalance(churchId),
      this.repo.balanceBefore(churchId, from),
      this.repo.listEntries(churchId, from, to),
    ]);
    return { month, openingBalance, carryOver: openingBalance + before, entries, categories };
  }

  async report(userId: number, yearRaw: unknown): Promise<FinanceReportView> {
    const year = guard(() => parseYear(yearRaw));
    const churchId = await this.churchId(userId);
    const [categories, openingBalance, before, cells] = await Promise.all([
      this.categories(churchId),
      this.repo.getOpeningBalance(churchId),
      this.repo.balanceBefore(churchId, `${year}-01-01`),
      this.repo.monthlyTotals(churchId, year),
    ]);
    const order = { income: categories.income.map(c => c.name), expense: categories.expense.map(c => c.name) };
    return { year, carryIn: openingBalance + before, rows: buildReportRows(cells, order) };
  }

  async givers(userId: number, yearRaw: unknown): Promise<{ year: number; items: FinanceGiverRow[] }> {
    const year = guard(() => parseYear(yearRaw));
    const churchId = await this.churchId(userId);
    return { year, items: await this.repo.giverTotals(churchId, year) };
  }

  async categoryTotals(userId: number, month: string): Promise<FinanceCategoryTotal[]> {
    const { from, to } = guard(() => monthRange(month));
    return this.repo.categoryTotals(await this.churchId(userId), from, to);
  }

  async create(userId: number, raw: unknown): Promise<FinanceEntryRow> {
    const entry = guard(() => parseEntryInput(raw));
    const churchId = await this.churchId(userId);
    await this.rememberCategories(churchId, [entry]);
    const [row] = await this.repo.insertEntries(churchId, userId, [entry]);
    return row;
  }

  /** 여러 줄을 한 번에(주일 헌금 몰아 적기 등). 한 줄이라도 틀리면 아무것도 넣지 않는다. */
  async createMany(userId: number, raw: unknown): Promise<{ count: number }> {
    if (!Array.isArray(raw) || raw.length === 0) throw new BadRequestException('넣을 내용이 없어요.');
    if (raw.length > MAX_BULK) throw new BadRequestException(`한 번에 ${MAX_BULK}줄까지 넣을 수 있어요.`);
    const entries = raw.map((r, i) => {
      try {
        return parseEntryInput(r);
      } catch (e) {
        if (e instanceof FinanceInputError) throw new BadRequestException(`${i + 1}번째 줄: ${e.message}`);
        throw e;
      }
    });
    const churchId = await this.churchId(userId);
    await this.rememberCategories(churchId, entries);
    const rows = await this.repo.insertEntries(churchId, userId, entries);
    return { count: rows.length };
  }

  async update(userId: number, id: number, raw: unknown): Promise<FinanceEntryRow> {
    const entry = guard(() => parseEntryInput(raw));
    const churchId = await this.churchId(userId);
    await this.rememberCategories(churchId, [entry]);
    const row = await this.repo.updateEntry(churchId, id, entry);
    if (!row) throw new NotFoundException('장부 내용을 찾을 수 없어요.');
    return row;
  }

  async remove(userId: number, id: number): Promise<void> {
    const ok = await this.repo.deleteEntry(await this.churchId(userId), id);
    if (!ok) throw new NotFoundException('장부 내용을 찾을 수 없어요.');
  }

  async addCategory(userId: number, kind: unknown, nameRaw: unknown): Promise<FinanceCategories> {
    if (!isFinanceKind(kind)) throw new BadRequestException('수입인지 지출인지 골라 주세요.');
    const name = typeof nameRaw === 'string' ? nameRaw.trim() : '';
    if (!name) throw new BadRequestException('항목 이름을 적어 주세요.');
    if (name.length > 40) throw new BadRequestException('항목 이름은 40자까지 적을 수 있어요.');
    const churchId = await this.churchId(userId);
    const current = await this.categories(churchId);
    if (current[kind].some(c => c.name === name)) throw new BadRequestException('이미 있는 항목이에요.');
    await this.repo.insertCategories(churchId, [{ kind, name, sortOrder: current[kind].length }]);
    return groupCategories(await this.repo.listCategories(churchId));
  }

  async removeCategory(userId: number, id: number): Promise<FinanceCategories> {
    const churchId = await this.churchId(userId);
    await this.repo.deleteCategory(churchId, id);
    return groupCategories(await this.repo.listCategories(churchId));
  }

  async setOpeningBalance(userId: number, raw: unknown): Promise<{ openingBalance: number }> {
    const v = typeof raw === 'string' ? Number(raw.replace(/[,\s원]/g, '')) : raw;
    if (typeof v !== 'number' || !Number.isInteger(v) || Math.abs(v) > MAX_AMOUNT) {
      throw new BadRequestException('처음 잔액을 원 단위 숫자로 적어 주세요.');
    }
    await this.repo.setOpeningBalance(await this.churchId(userId), v);
    return { openingBalance: v };
  }
}

function groupCategories(rows: FinanceCategoryRow[]): FinanceCategories {
  const out: FinanceCategories = { income: [], expense: [] };
  for (const r of rows) if (isFinanceKind(r.kind)) out[r.kind].push({ id: r.id, name: r.name });
  return out;
}
