import { OnchurchWorshipPptJobUseCase } from '@/onchurch/worship-ppt/onchurch-worship-ppt-job.usecase';

const job = {
  id: 7,
  churchId: 3,
  userId: 5,
  status: 'pending',
  bulletinName: '주보.pdf',
  bulletinKey: 'test/onchurch/worship-ppt/3/7/bulletin',
  templateId: 'church',
  colors: { main: '#1f3a5f', point: '#3b82c4' },
  files: [],
  error: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function setup(services: { name: string; items: { item: string; detail: string | null; leader: string | null }[] }[]) {
  const jobs = { findById: jest.fn().mockResolvedValue(job), update: jest.fn() };
  const s3 = {
    readObject: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4')),
    uploadStream: jest.fn().mockImplementation((_b: Buffer, _t: string, path: string) => Promise.resolve({ key: `test/${path}` })),
    deleteKeys: jest.fn(),
    keyOfUrl: jest.fn().mockReturnValue(null),
  };
  const gpt = { extract: jest.fn().mockResolvedValue({ churchName: null, serviceDate: '2026-12-13', services }) };
  const usage = { record: jest.fn() };
  const useCase = new OnchurchWorshipPptJobUseCase(
    {} as never,
    { findOneOrThrowById: jest.fn().mockResolvedValue({ isTest: false }) } as never,
    {} as never,
    { resolveManagedChurch: jest.fn().mockResolvedValue({ id: 3, ownerId: 9, name: '온교회', logoUrl: null }) } as never,
    jobs as never,
    { status: jest.fn() } as never,
    usage as never,
    gpt as never,
    s3 as never,
  );
  return { useCase, jobs, s3, gpt, usage };
}

describe('OnchurchWorshipPptJobUseCase.process', () => {
  const release = process.release;
  beforeAll(() => Object.defineProperty(process, 'release', { value: { name: 'jest' }, configurable: true }));
  afterAll(() => Object.defineProperty(process, 'release', { value: release, configurable: true }));

  it('주보를 읽어 PPT 를 저장하고, 만든 횟수를 남기고, 주보 원본을 지운다', async () => {
    const { useCase, jobs, s3, gpt, usage } = setup([{ name: '주일 예배', items: [{ item: '축도', detail: null, leader: null }] }]);
    await useCase.process(7);
    expect(gpt.extract).toHaveBeenCalledWith(Buffer.from('%PDF-1.4'), 'application/pdf', '주보.pdf');
    expect(jobs.update).toHaveBeenLastCalledWith(7, {
      status: 'done',
      files: [{ name: '2026-12-13 주일 예배.pptx', key: 'test/onchurch/worship-ppt/3/7/1.pptx', slides: 2, deckKey: 'test/onchurch/worship-ppt/3/7/1.json' }],
      bulletinKey: null,
      error: null,
    });
    expect(usage.record).toHaveBeenCalledWith(3, 5, 'worship-ppt');
    expect(s3.deleteKeys).toHaveBeenCalledWith(['test/onchurch/worship-ppt/3/7/bulletin']);
  });

  it('예배 순서를 찾지 못하면 실패 이유를 남긴다', async () => {
    const { useCase, jobs, usage } = setup([]);
    await useCase.process(7);
    expect(jobs.update).toHaveBeenLastCalledWith(7, {
      status: 'failed',
      error: '이 파일에서 예배 순서를 찾지 못했어요. 예배 순서가 있는 면을 선명하게 찍어 다시 올려 주세요.',
      bulletinKey: null,
    });
    expect(usage.record).not.toHaveBeenCalled();
  });
});

describe('OnchurchWorshipPptJobUseCase 웹 저장', () => {
  const release = process.release;
  beforeAll(() => Object.defineProperty(process, 'release', { value: { name: 'jest' }, configurable: true }));
  afterAll(() => Object.defineProperty(process, 'release', { value: release, configurable: true }));

  const deck = { version: 1, title: '주일 예배', slides: [{ bg: 'FFFFFF', elements: [] }] };
  function setupDone(file: Record<string, unknown>) {
    const row = {
      ...job,
      status: 'done',
      files: [{ name: '예배.pptx', key: 'prod/onchurch/worship-ppt/3/7/1.pptx', slides: 5, deckKey: 'prod/onchurch/worship-ppt/3/7/1.json', ...file }],
    };
    const jobs = { findById: jest.fn().mockResolvedValue(row), patchFile: jest.fn() };
    const s3 = {
      readObject: jest.fn().mockResolvedValue(Buffer.from(JSON.stringify(deck))),
      uploadStream: jest.fn().mockResolvedValue({ key: 'x' }),
      presignGet: jest.fn().mockResolvedValue('https://signed'),
    };
    const extract = { getManagedChurch: jest.fn().mockResolvedValue({ church: { id: 3 } }) };
    const useCase = new OnchurchWorshipPptJobUseCase(
      {} as never,
      {} as never,
      extract as never,
      {} as never,
      jobs as never,
      {} as never,
      {} as never,
      {} as never,
      s3 as never,
    );
    return { useCase, jobs, s3 };
  }

  it('저장은 슬라이드 데이터만 올리고 저장 횟수를 올린다(.pptx 는 뒤에서 만든다)', async () => {
    const { useCase, jobs, s3 } = setupDone({ deckRev: 2, pptxRev: 2 });
    await expect(useCase.saveDeck(5, 7, 0, deck)).resolves.toEqual({ slides: 1 });
    expect(s3.uploadStream.mock.calls[0].slice(1, 3)).toEqual(['application/json', 'onchurch/worship-ppt/3/7/1.json']);
    expect(jobs.patchFile).toHaveBeenCalledWith(7, 0, { slides: 1, deckRev: 3 });
  });

  it('받을 때 고친 내용이 .pptx 에 안 들어갔으면 먼저 만든다', async () => {
    const { useCase, jobs, s3 } = setupDone({ deckRev: 3, pptxRev: 2 });
    await expect(useCase.downloadUrl(5, 7, 0)).resolves.toEqual({ url: 'https://signed', name: '예배.pptx' });
    expect(s3.uploadStream).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.stringContaining('presentationml'),
      'onchurch/worship-ppt/3/7/1.pptx',
      undefined,
      'private',
    );
    expect(jobs.patchFile).toHaveBeenCalledWith(7, 0, { pptxRev: 3 });
  });

  it('이미 따라잡았으면 바로 주소를 준다', async () => {
    const { useCase, s3 } = setupDone({ deckRev: 3, pptxRev: 3 });
    await useCase.downloadUrl(5, 7, 0);
    expect(s3.uploadStream).not.toHaveBeenCalled();
  });
});

describe('OnchurchWorshipPptJobUseCase 마스터 보기', () => {
  const done = {
    ...job,
    status: 'done',
    bulletinKey: null,
    files: [{ name: '예배.pptx', key: 'prod/onchurch/worship-ppt/3/7/1.pptx', slides: 5, deckKey: 'k.json', deckRev: 1, pptxRev: 1 }],
  };
  function setupMaster(role: string) {
    const jobs = {
      findById: jest.fn().mockResolvedValue(done),
      listByChurchForMaster: jest.fn().mockResolvedValue([
        { ...done, deletedAt: null },
        { ...job, id: 8, status: 'failed', error: '실패', deletedAt: null },
        { ...job, id: 9, deletedAt: new Date() },
      ]),
    };
    const s3 = { presignGet: jest.fn().mockResolvedValue('https://signed') };
    const useCase = new OnchurchWorshipPptJobUseCase(
      {} as never,
      { findOneOrThrowById: jest.fn().mockResolvedValue({ role }) } as never,
      {} as never,
      {} as never,
      jobs as never,
      {} as never,
      {} as never,
      {} as never,
      s3 as never,
    );
    return { useCase, jobs, s3 };
  }

  it('마스터가 아니면 볼 수 없다', async () => {
    const { useCase } = setupMaster('user');
    await expect(useCase.masterList(1, 3)).rejects.toThrow('마스터 권한이 필요합니다.');
    await expect(useCase.masterDownloadUrl(1, 7, 0)).rejects.toThrow('마스터 권한이 필요합니다.');
    await expect(useCase.masterBulletinUrl(1, 7)).rejects.toThrow('마스터 권한이 필요합니다.');
  });

  it('교회가 지운 작업까지 보여 주고, 주보 원본이 남은 것만 받을 수 있다고 알려 준다', async () => {
    const { useCase, jobs } = setupMaster('master');
    const items = await useCase.masterList(1, 3);
    expect(jobs.listByChurchForMaster).toHaveBeenCalledWith(3, 100);
    expect(items.map(i => [i.id, i.status, i.deleted, i.hasBulletin])).toEqual([
      [7, 'done', false, false],
      [8, 'failed', false, true],
      [9, 'pending', true, false],
    ]);
    expect(items[0].files).toEqual([{ name: '예배.pptx', slides: 5, editable: true }]);
  });

  it('PPT 를 내려받는 주소를 준다', async () => {
    const { useCase, s3 } = setupMaster('master');
    await expect(useCase.masterDownloadUrl(1, 7, 0)).resolves.toEqual({ url: 'https://signed', name: '예배.pptx' });
    expect(s3.presignGet).toHaveBeenCalledWith('prod/onchurch/worship-ppt/3/7/1.pptx', 300, '예배.pptx');
  });

  it('주보 원본이 없으면 찾을 수 없다고 한다', async () => {
    const { useCase, jobs, s3 } = setupMaster('master');
    await expect(useCase.masterBulletinUrl(1, 7)).rejects.toThrow('주보 파일을 찾을 수 없어요.');
    jobs.findById.mockResolvedValue({ ...job, status: 'failed' });
    await expect(useCase.masterBulletinUrl(1, 7)).resolves.toEqual({ url: 'https://signed', name: '주보.pdf' });
    expect(s3.presignGet).toHaveBeenCalledWith('test/onchurch/worship-ppt/3/7/bulletin', 300, '주보.pdf');
  });
});
