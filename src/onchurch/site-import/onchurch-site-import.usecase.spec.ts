import { OnchurchSiteImportUseCase, sourceKey, transportIcon } from '@/onchurch/site-import/onchurch-site-import.usecase';
import { SiteExtractError } from '@/onchurch/site-import/site-extractor';
import { SiteImportJobRow } from '@/onchurch/site-import/site-import.repository';
import { SiteExtraction } from '@/onchurch/site-import/site-import.types';

const RESULT: SiteExtraction = {
  sourceUrl: 'http://old.church.kr/',
  info: {
    name: '옛교회',
    address: '서울시 중구 세종대로 1',
    phone: '02-123-4567',
    email: null,
    pastorName: '홍길동',
    pastorGreeting: '환영합니다.',
    worships: [{ name: '주일 예배', time: '주일 오전 11:00', place: '본당', daily: false }],
    tagline: '말씀으로 서는 교회',
    visions: [{ title: '예배', description: '하나님께 드리는 예배' }],
    histories: [{ year: '2012', title: '교회 설립', description: null }],
    transportations: [{ tag: '지하철', title: '4호선 산본역', description: '도보 5분' }],
    staffs: [{ name: '김전도', role: '전도사' }],
    banners: ['http://old.church.kr/main1.jpg'],
  },
  boards: [],
  posts: [
    {
      id: 's1',
      type: 'sermon',
      board: '주일설교',
      title: '사랑',
      date: '2026-12-07',
      url: 'http://old.church.kr/s/1',
      text: '본문',
      videoUrl: 'https://www.youtube.com/watch?v=aaaaaaaaaaa',
      images: [],
    },
    {
      id: 'n1',
      type: 'notice',
      board: '교회소식',
      title: '성탄 예배',
      date: null,
      url: 'http://old.church.kr/n/1',
      text: '안내',
      videoUrl: null,
      images: ['http://old.church.kr/a.jpg'],
    },
    {
      id: 'g1',
      type: 'gallery',
      board: '앨범',
      title: '수련회',
      date: '2026-08-01',
      url: 'http://old.church.kr/g/1',
      text: null,
      videoUrl: null,
      images: ['http://old.church.kr/b.jpg', 'http://old.church.kr/c.jpg'],
    },
  ],
  warnings: [],
};

function row(over: Partial<SiteImportJobRow> = {}): SiteImportJobRow {
  return {
    id: 7,
    churchId: 3,
    userId: 5,
    sourceUrl: 'http://old.church.kr/',
    status: 'extracted',
    progress: null,
    result: RESULT,
    applyRequest: null,
    applied: null,
    error: null,
    idleSeconds: 10,
    createdAt: new Date('2026-12-14T00:00:00Z'),
    updatedAt: new Date('2026-12-14T00:00:00Z'),
    ...over,
  };
}

function setup(job: SiteImportJobRow | null = row()) {
  const queue = { add: jest.fn() };
  const resolver = { resolveMasterChurch: jest.fn().mockResolvedValue({ id: 3 }) };
  const jobs = {
    findLatest: jest.fn().mockResolvedValue(job),
    findById: jest.fn().mockResolvedValue(job),
    countRecent: jest.fn().mockResolvedValue(0),
    create: jest.fn().mockResolvedValue(row({ status: 'extracting', result: null, progress: '준비 중' })),
    setProgress: jest.fn(),
    markExtracted: jest.fn(),
    markFailed: jest.fn(),
    startApplying: jest.fn().mockResolvedValue(true),
    markApplied: jest.fn(),
    markApplyFailed: jest.fn(),
    importedKeys: jest.fn().mockResolvedValue(new Set<string>()),
    updateChurchContact: jest.fn(),
    upsertPastor: jest.fn(),
    appendWorships: jest.fn(),
    openPages: jest.fn(),
    appendRows: jest.fn(),
  };
  const extractor = { extract: jest.fn() };
  const imports = {
    findChurch: jest.fn().mockResolvedValue({ id: 3, ownerId: 9 }),
    isImported: jest.fn().mockResolvedValue(false),
    markImported: jest.fn(),
    findOrCreateSermonSeries: jest.fn().mockResolvedValue(11),
    insertSermon: jest.fn().mockResolvedValue(101),
    ensureNoticeCategory: jest.fn(),
    insertNotice: jest.fn().mockResolvedValue(201),
    findOrCreateGalleryCategory: jest.fn().mockResolvedValue(21),
    insertGalleryItems: jest.fn().mockResolvedValue([301, 302]),
  };
  const images = { copy: jest.fn().mockImplementation((url: string) => Promise.resolve(url.replace('http://old.church.kr/', 'https://s3/'))) };
  const useCase = new OnchurchSiteImportUseCase(queue as never, resolver as never, jobs as never, extractor as never, imports as never, images as never);
  return { useCase, queue, jobs, extractor, imports, images };
}

describe('OnchurchSiteImportUseCase', () => {
  it('start: 주소를 다듬어 작업을 만들고 큐에 넣는다', async () => {
    const { useCase, jobs, queue } = setup(null);
    const view = await useCase.start(5, 'old.church.kr');
    expect(jobs.create).toHaveBeenCalledWith(3, 5, 'http://old.church.kr/');
    expect(queue.add).toHaveBeenCalledWith('extract', { jobId: 7, kind: 'extract' }, { removeOnComplete: true, removeOnFail: 100 });
    expect(view.status).toBe('extracting');
  });

  it('start: 하루 5번을 넘으면 429', async () => {
    const { useCase, jobs } = setup(null);
    jobs.countRecent.mockResolvedValue(5);
    await expect(useCase.start(5, 'old.church.kr')).rejects.toMatchObject({ status: 429 });
    expect(jobs.create).not.toHaveBeenCalled();
  });

  it('start: 가져오는 중이면 409, 30분 넘게 멈춘 작업은 무시', async () => {
    const running = setup(row({ status: 'extracting', idleSeconds: 60 }));
    await expect(running.useCase.start(5, 'old.church.kr')).rejects.toMatchObject({ status: 409 });
    const stale = setup(row({ status: 'extracting', idleSeconds: 1801 }));
    await expect(stale.useCase.start(5, 'old.church.kr')).resolves.toMatchObject({ status: 'extracting' });
  });

  it('latest: 멈춘 추출은 실패로, 이미 옮긴 글을 표시', async () => {
    const { useCase, jobs } = setup(row());
    jobs.importedKeys.mockResolvedValue(new Set([sourceKey('http://old.church.kr/n/1')]));
    await expect(useCase.latest(5)).resolves.toMatchObject({ status: 'extracted', importedPostIds: ['n1'] });

    const stale = setup(row({ status: 'extracting', idleSeconds: 4000, result: null }));
    await expect(stale.useCase.latest(5)).resolves.toMatchObject({ status: 'failed', error: '가져오다가 멈췄어요. 다시 시도해 주세요.' });
  });

  it('apply: 다른 교회 작업은 404, 고른 게 없으면 400, 모르는 id 는 버린다', async () => {
    const other = setup(row({ churchId: 99 }));
    await expect(other.useCase.apply(5, 7, { info: ['address'], postIds: [] })).rejects.toMatchObject({ status: 404 });

    const { useCase, jobs, queue } = setup();
    await expect(useCase.apply(5, 7, { info: [], postIds: ['zz'] })).rejects.toMatchObject({ status: 400 });
    await useCase.apply(5, 7, { info: ['address', 'bogus' as never], postIds: ['s1', 's1', 'zz'] });
    expect(jobs.startApplying).toHaveBeenCalledWith(7, { info: ['address'], postIds: ['s1'] });
    expect(queue.add).toHaveBeenCalledWith('apply', { jobId: 7, kind: 'apply' }, { removeOnComplete: true, removeOnFail: 100 });
  });

  it('process extract: 결과 저장, 알려진 실패는 그 문구로', async () => {
    const ok = setup(row({ status: 'extracting', result: null }));
    ok.extractor.extract.mockResolvedValue(RESULT);
    await ok.useCase.process(7, 'extract');
    expect(ok.jobs.markExtracted).toHaveBeenCalledWith(7, RESULT);

    const bad = setup(row({ status: 'extracting', result: null }));
    bad.extractor.extract.mockRejectedValue(new SiteExtractError('홈페이지를 열 수 없어요.'));
    await bad.useCase.process(7, 'extract');
    expect(bad.jobs.markFailed).toHaveBeenCalledWith(7, '홈페이지를 열 수 없어요.');
  });

  it('process apply: 정보·설교·소식·사진을 넣고 기록을 남긴다', async () => {
    const { useCase, jobs, imports } = setup(
      row({
        status: 'applying',
        applyRequest: {
          info: ['address', 'phone', 'email', 'tagline', 'pastor', 'worships', 'vision', 'history', 'staff', 'directions', 'banners'],
          postIds: ['s1', 'n1', 'g1'],
        },
      }),
    );
    await useCase.process(7, 'apply');

    expect(jobs.updateChurchContact).toHaveBeenCalledWith(3, { address: '서울시 중구 세종대로 1', phone: '02-123-4567', tagline: '말씀으로 서는 교회' });
    expect(jobs.appendRows).toHaveBeenCalledWith('onchurch_visions', 3, ['ko'], [{ ko: '예배', description: '하나님께 드리는 예배' }]);
    expect(jobs.appendRows).toHaveBeenCalledWith('onchurch_histories', 3, ['year', 'title'], [{ year: '2012', title: '교회 설립', description: null }]);
    expect(jobs.appendRows).toHaveBeenCalledWith('onchurch_staffs', 3, ['name'], [{ name: '김전도', role: '전도사' }]);
    expect(jobs.appendRows).toHaveBeenCalledWith(
      'onchurch_transportations',
      3,
      ['title'],
      [{ icon: '🚇', tag: '지하철', title: '4호선 산본역', description: '도보 5분' }],
    );
    expect(jobs.appendRows).toHaveBeenCalledWith('onchurch_banners', 3, ['image_url'], [{ title: '옛교회', image_url: 'https://s3/main1.jpg' }]);
    expect(imports.markImported).toHaveBeenCalledWith(3, sourceKey('http://old.church.kr/main1.jpg'), 'banner', 0);
    expect(jobs.upsertPastor).toHaveBeenCalledWith(3, '홍길동', '환영합니다.');
    expect(jobs.appendWorships).toHaveBeenCalledWith(3, RESULT.info.worships);
    expect(imports.insertSermon).toHaveBeenCalledWith({
      churchId: 3,
      seriesId: 11,
      title: '사랑',
      pastor: '홍길동',
      date: '2026-12-07',
      videoUrl: 'https://www.youtube.com/watch?v=aaaaaaaaaaa',
      summary: '본문',
      createdAt: '2026-12-07T00:00:00Z',
    });
    expect(imports.insertNotice).toHaveBeenCalledWith(expect.objectContaining({ category: '교회소식', title: '성탄 예배', imageUrls: ['https://s3/a.jpg'] }));
    expect(imports.insertGalleryItems).toHaveBeenCalledWith([
      expect.objectContaining({ categoryId: 21, title: '수련회', date: '2026-08-01', photoUrl: 'https://s3/b.jpg', sortOrder: 0 }),
      expect.objectContaining({ categoryId: 21, title: '수련회', date: '2026-08-01', photoUrl: 'https://s3/c.jpg', sortOrder: 1 }),
    ]);
    expect(imports.markImported).toHaveBeenCalledWith(3, sourceKey('http://old.church.kr/s/1'), 'sermon', 101);
    expect(jobs.markApplied).toHaveBeenCalledWith(7, {
      info: ['address', 'phone', 'tagline', 'pastor', 'worships', 'vision', 'history', 'staff', 'directions', 'banners'],
      sermons: 1,
      notices: 1,
      galleries: 1,
      skipped: 0,
      failed: 0,
      errors: [],
    }); // 들어간 내용의 페이지를 켜고 추천(베스트) 섹션 디자인으로
    expect(jobs.openPages).toHaveBeenCalledWith(3, ['sermons', 'notices', 'gallery', 'about', 'worship', 'about-vision', 'about-history', 'about-staff'], {
      sermons: 'magazine',
      news: 'modern',
      gallery: 'magazine',
      pastor: 'modern',
      worship: 'modern',
      visit: 'modern',
      banner: 'modern',
    });
  });

  it('process apply: 이미 옮긴 글·사진을 못 옮긴 사진 글은 건너뛰고, 글 하나 실패는 기록만', async () => {
    const { useCase, jobs, imports, images } = setup(row({ status: 'applying', applyRequest: { info: [], postIds: ['s1', 'n1', 'g1'] } }));
    imports.isImported.mockImplementation((_c: number, key: string) => Promise.resolve(key === sourceKey('http://old.church.kr/s/1')));
    imports.insertNotice.mockRejectedValue(new Error('db'));
    images.copy.mockResolvedValue(null);
    await useCase.process(7, 'apply');
    expect(imports.insertSermon).not.toHaveBeenCalled();
    expect(imports.insertGalleryItems).not.toHaveBeenCalled();
    expect(jobs.markApplied).toHaveBeenCalledWith(7, { info: [], sermons: 0, notices: 0, galleries: 0, skipped: 2, failed: 1, errors: ['성탄 예배: db'] });
    expect(jobs.openPages).toHaveBeenCalledWith(3, [], {});
  });
});

describe('transportIcon', () => {
  it('교통편 종류에 맞는 아이콘', () => {
    expect(transportIcon('지하철')).toBe('🚇');
    expect(transportIcon('버스')).toBe('🚌');
    expect(transportIcon('주차')).toBe('🚗');
    expect(transportIcon('기타')).toBeNull();
  });
});
