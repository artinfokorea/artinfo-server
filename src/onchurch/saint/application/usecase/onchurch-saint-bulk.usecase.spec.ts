import { OnchurchBulkCreateMySaintsUseCase } from '@/onchurch/saint/application/usecase/onchurch-saint-bulk.usecase';
import { OnchurchSaintWriteCommand } from '@/onchurch/saint/application/command/onchurch-saint-write.command';
import { OnchurchSaintChurchNotConfigured } from '@/onchurch/saint/domain/exception/onchurch-saint.exception';
import { IOnchurchSaintRepository, OnchurchSaintWriteParams } from '@/onchurch/saint/domain/repository/onchurch-saint.repository.interface';
import { IOnchurchSaintTagRepository } from '@/onchurch/saint/domain/repository/onchurch-saint-tag.repository.interface';
import { IOnchurchSaintTagLinkRepository } from '@/onchurch/saint/domain/repository/onchurch-saint-tag-link.repository.interface';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';

/**
 * 교회 10 — 우리 교회 태그: 1 청년부, 2 찬양대 (태그 99 는 다른 교회 것)
 * 기대:
 * - 엑셀에서 읽은 성도 여러 명을 한 번에 등록하고, 등록한 수를 돌려준다 (새 id 는 101, 102, ...)
 * - 각 성도에 붙인 태그 중 우리 교회 태그만 연결한다 (99 는 버린다, 같은 태그를 두 번 적어도 한 번만)
 * - 관리하는 교회가 없으면 등록하지 않고 예외를 던진다
 */
function command(name: string): OnchurchSaintWriteCommand {
  return new OnchurchSaintWriteCommand({
    name,
    photoUrl: null,
    birthDate: null,
    gender: null,
    phone: null,
    email: null,
    address: null,
    position: null,
    ordinationDate: null,
    faithLevel: null,
  });
}

function build(options: { noChurch?: boolean } = {}) {
  const created: { churchId: number; names: string[] }[] = [];
  const links: { churchId: number; links: { saintId: number; tagId: number }[] }[] = [];
  const repo = {
    createMany: async (churchId: number, items: OnchurchSaintWriteParams[]) => {
      created.push({ churchId, names: items.map(i => i.name) });
      return items.map((i, idx) => ({ ...i, id: 101 + idx, churchId }));
    },
  } as unknown as IOnchurchSaintRepository;
  const tagRepo = {
    findByIds: async (_churchId: number, ids: number[]) => ids.filter(id => id === 1 || id === 2).map(id => ({ id })),
  } as unknown as IOnchurchSaintTagRepository;
  const linkRepo = {
    createMany: async (churchId: number, items: { saintId: number; tagId: number }[]) => {
      links.push({ churchId, links: items });
    },
  } as unknown as IOnchurchSaintTagLinkRepository;
  const resolver = {
    resolveManagedChurch: async () => (options.noChurch ? null : { id: 10 }),
  } as unknown as OnchurchChurchManagerResolver;
  return { useCase: new OnchurchBulkCreateMySaintsUseCase(repo, tagRepo, linkRepo, resolver), created, links };
}

describe('성도 명부 엑셀 일괄 등록', () => {
  it('여러 명을 한 번에 등록하고 등록한 수를 돌려준다', async () => {
    const { useCase, created, links } = build();
    const count = await useCase.execute(7, [
      { command: command('김은혜'), tagIds: [] },
      { command: command('박소망'), tagIds: [] },
      { command: command('이믿음'), tagIds: [] },
    ]);
    expect(count).toBe(3);
    expect(created).toEqual([{ churchId: 10, names: ['김은혜', '박소망', '이믿음'] }]);
    expect(links).toEqual([]);
  });

  it('우리 교회 태그만 연결한다', async () => {
    const { useCase, links } = build();
    await useCase.execute(7, [
      { command: command('김은혜'), tagIds: [1, 99, 1] },
      { command: command('박소망'), tagIds: [] },
      { command: command('이믿음'), tagIds: [2, 1] },
    ]);
    expect(links).toEqual([
      {
        churchId: 10,
        links: [
          { saintId: 101, tagId: 1 },
          { saintId: 103, tagId: 2 },
          { saintId: 103, tagId: 1 },
        ],
      },
    ]);
  });

  it('관리하는 교회가 없으면 등록하지 않는다', async () => {
    const { useCase, created } = build({ noChurch: true });
    await expect(useCase.execute(7, [{ command: command('김은혜'), tagIds: [] }])).rejects.toBeInstanceOf(OnchurchSaintChurchNotConfigured);
    expect(created).toEqual([]);
  });
});
