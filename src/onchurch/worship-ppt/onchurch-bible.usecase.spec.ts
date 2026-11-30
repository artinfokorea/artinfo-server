import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OnchurchBibleUseCase } from '@/onchurch/worship-ppt/onchurch-bible.usecase';

/**
 * 예배 PPT 성경 본문 (기관 검토용)
 * 기대:
 * - 등록·상태 조회·삭제는 마스터만
 * - 등록은 개역개정 66권 전체 파일만 받는다
 * - 본문 조회는 소유자가 테스트 계정인 교회 관리자만, 하루 300번까지
 * - 등록된 본문이 없으면 version 이 null
 */
function build(opts: { role?: string; isTest?: boolean; church?: unknown; used?: number; version?: string | null } = {}) {
  const userRepository = { findOneOrThrowById: jest.fn().mockResolvedValue({ id: 9, role: opts.role ?? 'owner', isTest: opts.isTest ?? true }) };
  const managerResolver = { resolveManagedChurch: jest.fn().mockResolvedValue(opts.church === undefined ? { id: 5, ownerId: 9 } : opts.church) };
  const usage = { countToday: jest.fn().mockResolvedValue(opts.used ?? 0), record: jest.fn() };
  const version = opts.version === undefined ? '개역개정' : opts.version;
  const repository = {
    status: jest.fn().mockResolvedValue({ version, count: version ? 2 : 0 }),
    findChapters: jest.fn().mockResolvedValue([{ book: 0, chapter: 1, from: 1, to: 1, text: '예시' }]),
    replaceAll: jest.fn(),
    clear: jest.fn(),
  };
  const useCase = new OnchurchBibleUseCase(userRepository as any, managerResolver as any, usage as any, repository as any);
  return { useCase, usage, repository };
}

const range = { book: 0, fromChapter: 1, from: 1, toChapter: 1, to: 1 };
const file = (text: string) => ({ buffer: Buffer.from(text), originalname: 'a.txt', mimetype: 'text/plain', size: 1 });

describe('OnchurchBibleUseCase', () => {
  it('마스터가 아니면 등록·조회·삭제 403', async () => {
    const { useCase, repository } = build();
    await expect(useCase.importFile(1, file('x'))).rejects.toThrow(ForbiddenException);
    await expect(useCase.status(1)).rejects.toThrow(ForbiddenException);
    await expect(useCase.clear(1)).rejects.toThrow(ForbiddenException);
    expect(repository.clear).not.toHaveBeenCalled();
  });

  it('파일이 없거나 개역개정 전체가 아니면 400, 기존 본문은 그대로', async () => {
    const { useCase, repository } = build({ role: 'master' });
    await expect(useCase.importFile(1, undefined)).rejects.toThrow(BadRequestException);
    await expect(useCase.importFile(1, file('요3:16 저를 믿는 예시'))).rejects.toThrow('개역개정 파일이 아닙니다.');
    await expect(useCase.importFile(1, file('요3:16 그를 믿는 예시 않고'))).rejects.toThrow('66권');
    expect(repository.replaceAll).not.toHaveBeenCalled();
  });

  it('마스터는 삭제할 수 있다', async () => {
    const { useCase, repository } = build({ role: 'master' });
    await useCase.clear(1);
    expect(repository.clear).toHaveBeenCalledTimes(1);
  });

  it('테스트 교회가 아니거나 관리하는 교회가 없으면 본문 403', async () => {
    const notTest = build({ isTest: false });
    await expect(notTest.useCase.findVerses(1, [range])).rejects.toThrow(ForbiddenException);
    await expect(build({ church: null }).useCase.findVerses(1, [range])).rejects.toThrow(ForbiddenException);
    expect(notTest.repository.findChapters).not.toHaveBeenCalled();
  });

  it('하루 300번을 넘기면 429', async () => {
    const { useCase, repository } = build({ used: 300 });
    const error = await useCase.findVerses(1, [range]).catch(e => e);
    expect(error.getStatus()).toBe(429);
    expect(repository.findChapters).not.toHaveBeenCalled();
  });

  it('요청한 구절만 주고 사용 기록을 남긴다', async () => {
    const { useCase, usage } = build();
    await expect(useCase.findVerses(1, [range])).resolves.toEqual({
      version: '개역개정',
      results: [{ paragraphs: ['1 예시'], missing: [], truncated: false }],
    });
    expect(usage.record).toHaveBeenCalledWith(5, 1, 'bible-verses');
  });

  it('등록된 본문이 없으면 version null', async () => {
    await expect(build({ version: null }).useCase.findVerses(1, [range])).resolves.toEqual({ version: null, results: [] });
  });
});
