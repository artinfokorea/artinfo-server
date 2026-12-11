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
