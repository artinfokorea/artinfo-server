import { importedPages, openInEnabledPages } from '@/onchurch/site-import/site-import-pages';

const base = { info: [], sermons: 0, notices: 0, galleries: 0, skipped: 0, failed: 0, errors: [] };

describe('importedPages', () => {
  it('들어간 내용의 페이지와 추천 섹션 디자인', () => {
    expect(importedPages({ ...base, info: ['pastor', 'worships', 'address'], sermons: 3, notices: 1, galleries: 2 })).toEqual({
      pages: ['sermons', 'notices', 'gallery', 'about', 'worship'],
      sections: { sermons: 'magazine', news: 'modern', gallery: 'magazine', pastor: 'modern', worship: 'modern', visit: 'modern' },
    });
  });

  it('새로 들어간 게 없으면 아무것도 바꾸지 않는다', () => {
    expect(importedPages({ ...base, skipped: 5 })).toEqual({ pages: [], sections: {} });
  });
});

describe('openInEnabledPages', () => {
  it('꺼진 페이지를 켜고 홈 숨김을 지운다(순서 유지)', () => {
    expect(openInEnabledPages(['about', 'hide:sermons', 'schedule', 'hide:events'], ['sermons', 'about'], ['sermons'])).toEqual([
      'about',
      'schedule',
      'hide:events',
      'sermons',
    ]);
  });

  it('빈 목록(전부 켜짐)은 그대로', () => {
    expect(openInEnabledPages([], ['sermons'], ['sermons'])).toEqual([]);
  });
});

describe('importedPages — 교회 소개 탭·배너', () => {
  it('비전·연혁·섬기는 사람들은 교회 소개와 그 탭을 켜고, 배너·교통편은 홈 섹션만', () => {
    expect(importedPages({ ...base, info: ['vision', 'staff', 'banners', 'directions'] })).toEqual({
      pages: ['about', 'about-vision', 'about-staff'],
      sections: { pastor: 'modern', banner: 'modern', visit: 'modern' },
    });
  });
});
