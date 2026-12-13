import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OnchurchFinanceUseCase } from '@/onchurch/finance/onchurch-finance.usecase';
import { OnchurchFinanceRepository } from '@/onchurch/finance/onchurch-finance.repository';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';

function setup(church: { id: number; ownerId: number } | null = { id: 7, ownerId: 1 }, viewers: number[] = []) {
  const categories: { id: number; kind: string; name: string; sortOrder: number }[] = [];
  const repo = {
    listCategories: jest.fn(async () => [...categories]),
    insertCategories: jest.fn(async (_c: number, items: { kind: string; name: string; sortOrder: number }[]) => {
      for (const it of items) categories.push({ id: categories.length + 1, ...it });
    }),
    getOpeningBalance: jest.fn(async () => 1_000_000),
    balanceBefore: jest.fn(async () => 250_000),
    listEntries: jest.fn(async () => []),
    insertEntries: jest.fn(async (_c: number, _u: number, entries: unknown[]) => entries.map((e, i) => ({ id: i + 1, ...(e as object) }))),
    monthlyTotals: jest.fn(async () => []),
    isViewer: jest.fn(async (_c: number, u: number) => viewers.includes(u)),
    listViewerIds: jest.fn(async () => [...viewers]),
    setViewers: jest.fn(async () => undefined),
  };
  const resolver = { resolveManagedChurch: jest.fn(async () => church) };
  const useCase = new OnchurchFinanceUseCase(repo as unknown as OnchurchFinanceRepository, resolver as unknown as OnchurchChurchManagerResolver);
  return { useCase, repo, categories };
}

const line = { kind: 'income', date: '2026-12-06', category: '십일조', amount: 50000, person: '김은혜' };

describe('OnchurchFinanceUseCase', () => {
  it('한 달 장부: 이월 잔액 = 처음 잔액 + 지난 달까지 합, 항목이 없으면 기본 항목을 넣는다', async () => {
    const { useCase, repo } = setup();
    const view = await useCase.ledger(1, '2026-12');
    expect(view.carryOver).toBe(1_250_000);
    expect(view.openingBalance).toBe(1_000_000);
    expect(repo.balanceBefore).toHaveBeenCalledWith(7, '2026-12-01');
    expect(repo.listEntries).toHaveBeenCalledWith(7, '2026-12-01', '2027-01-01');
    expect(view.categories.income.map(c => c.name)).toEqual(['십일조', '주일헌금', '감사헌금', '선교헌금', '건축헌금', '절기헌금', '구제헌금', '기타수입']);
    expect(view.categories.expense[0].name).toBe('사례비');
  });

  it('대표가 아닌 관리자는 지정됐을 때만 장부를 본다', async () => {
    const notListed = setup({ id: 7, ownerId: 1 }, []);
    await expect(notListed.useCase.ledger(2, '2026-12')).rejects.toBeInstanceOf(ForbiddenException);
    expect((await notListed.useCase.access(2)).canView).toBe(false);
    const listed = setup({ id: 7, ownerId: 1 }, [2]);
    await expect(listed.useCase.ledger(2, '2026-12')).resolves.toBeDefined();
    expect(await listed.useCase.access(2)).toEqual({ canView: true, isOwner: false, viewerIds: [] });
  });

  it('볼 사람은 대표만 정하고, 대표 본인·중복은 빼고 저장한다', async () => {
    const { useCase, repo } = setup({ id: 7, ownerId: 1 }, [2]);
    await expect(useCase.setViewers(2, [3])).rejects.toBeInstanceOf(ForbiddenException);
    await expect(useCase.setViewers(1, ['3'])).rejects.toBeInstanceOf(BadRequestException);
    expect(await useCase.setViewers(1, [5, 1, 3, 5])).toEqual({ canView: true, isOwner: true, viewerIds: [3, 5] });
    expect(repo.setViewers).toHaveBeenCalledWith(7, [3, 5]);
    expect(await useCase.access(1)).toEqual({ canView: true, isOwner: true, viewerIds: [2] });
  });

  it('교회 관리자가 아니면 403', async () => {
    const { useCase } = setup(null);
    await expect(useCase.ledger(1, '2026-12')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('처음 쓰는 항목 이름은 항목 목록 끝에 더한다', async () => {
    const { useCase, categories } = setup();
    await useCase.create(1, { ...line, category: '바자회수익' });
    const income = categories.filter(c => c.kind === 'income');
    expect(income[income.length - 1]).toMatchObject({ name: '바자회수익', sortOrder: 8 });
  });

  it('여러 줄 넣기: 한 줄이라도 틀리면 몇 번째 줄인지 알려 주고 아무것도 넣지 않는다', async () => {
    const { useCase, repo } = setup();
    await expect(useCase.createMany(1, [line, { ...line, amount: 0 }])).rejects.toThrow(
      new BadRequestException('2번째 줄: 금액은 1원 이상 1조 원 미만으로 적어 주세요.'),
    );
    expect(repo.insertEntries).not.toHaveBeenCalled();

    await expect(useCase.createMany(1, [line, line])).resolves.toEqual({ count: 2 });
  });

  it('처음 잔액은 쉼표 붙은 글자도 받고 음수도 된다', async () => {
    const { useCase } = setup();
    (useCase as unknown as { repo: { setOpeningBalance: jest.Mock } }).repo.setOpeningBalance = jest.fn();
    await expect(useCase.setOpeningBalance(1, '-1,200,000')).resolves.toEqual({ openingBalance: -1_200_000 });
    await expect(useCase.setOpeningBalance(1, 1.5)).rejects.toBeInstanceOf(BadRequestException);
  });
});
