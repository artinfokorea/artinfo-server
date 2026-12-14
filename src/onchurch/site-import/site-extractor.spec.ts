import { SiteExtractError, SiteExtractor } from '@/onchurch/site-import/site-extractor';
import { INFO_PROMPT, LIST_PROMPT, PLAN_PROMPT } from '@/onchurch/site-import/site-import-gpt.service';

const MENU = `<a href="/about.html">교회 소개</a><a href="/sermon/list.php">주일설교</a><a href="/photo/list.php">교회앨범</a><img src="/img/main.jpg">`;
const FOOT = `<p>서울시 중구 세종대로 1 · 02-123-4567</p>`;
const SITE: Record<string, string> = {
  'http://old.church.kr/': `<html><body>${MENU}<p>환영합니다</p>${FOOT}</body></html>`,
  'http://old.church.kr/about.html': `<html><body>${MENU}<p>담임목사 홍길동</p><p>주일 예배 오전 11시</p>${FOOT}</body></html>`,
  'http://old.church.kr/sermon/list.php': `<html><body>${MENU}<a href="/sermon/view.php?id=2">사랑의 계명</a><a href="/sermon/view.php?id=1">믿음</a>${FOOT}</body></html>`,
  'http://old.church.kr/sermon/view.php?id=2': `<html><body>${MENU}<h1>사랑의 계명</h1><p>요한복음 13장</p><iframe src="https://www.youtube.com/embed/aaaaaaaaaaa"></iframe>${FOOT}</body></html>`,
  'http://old.church.kr/sermon/view.php?id=1': `<html><body>${MENU}<h1>믿음</h1><p>히브리서 11장</p>${FOOT}</body></html>`,
  'http://old.church.kr/photo/list.php': `<html><body>${MENU}<a href="/photo/view.php?id=9">수련회</a>${FOOT}</body></html>`,
  'http://old.church.kr/photo/view.php?id=9': `<html><body>${MENU}<img src="/data/camp1.jpg"><img src="/data/camp2.jpg">${FOOT}</body></html>`,
};

function setup(gptAnswers?: (system: string, user: string) => Record<string, unknown> | null) {
  const fetcher = { fetchPage: jest.fn((url: string) => Promise.resolve(SITE[url] ? { url, html: SITE[url] } : null)) };
  const gpt = {
    json: jest.fn((system: string, user: string) => {
      if (gptAnswers) return Promise.resolve(gptAnswers(system, user));
      if (system === PLAN_PROMPT) {
        return Promise.resolve({
          infoLinks: [1, 99],
          boards: [
            { link: 2, type: 'sermon', name: '주일설교' },
            { link: 3, type: 'gallery', name: '교회앨범' },
            { link: 2, type: 'notice', name: '중복' },
          ],
        });
      }
      if (system === INFO_PROMPT) {
        return Promise.resolve({
          name: '옛교회',
          address: '서울시 중구 세종대로 1',
          phone: '02-123-4567',
          email: '',
          pastorName: '홍길동',
          pastorGreeting: null,
          worships: [{ name: '주일 예배', time: '주일 오전 11:00', place: null }, { name: '시간 없음' }],
        });
      }
      if (system === LIST_PROMPT && user.startsWith('게시판: 주일설교')) {
        // 링크 목록: 1~3 메뉴, 4 = id=2, 5 = id=1
        return Promise.resolve({
          posts: [{ link: 4, title: '사랑의 계명', date: '2026.12.7' }, { link: 5, title: '믿음', date: null }, { link: 1 }],
          nextPageLink: null,
        });
      }
      if (system === LIST_PROMPT) return Promise.resolve({ posts: [{ link: 4, title: '수련회', date: '2026-08-01' }], nextPageLink: null });
      return Promise.resolve(null);
    }),
  };
  return { extractor: new SiteExtractor(fetcher as never, gpt as never), fetcher, gpt };
}

describe('SiteExtractor', () => {
  const noop = () => Promise.resolve();

  it('메뉴를 분석해 기본 정보와 게시판 글을 뽑고, 메뉴·꼬리말은 걷어 낸다', async () => {
    const { extractor } = setup();
    const r = await extractor.extract('http://old.church.kr/', noop);

    expect(r.info).toEqual({
      name: '옛교회',
      address: '서울시 중구 세종대로 1',
      phone: '02-123-4567',
      email: null,
      pastorName: '홍길동',
      pastorGreeting: null,
      worships: [{ name: '주일 예배', time: '주일 오전 11:00', place: null, daily: false }],
    });
    expect(r.boards).toEqual([
      { type: 'sermon', name: '주일설교', url: 'http://old.church.kr/sermon/list.php', count: 2 },
      { type: 'gallery', name: '교회앨범', url: 'http://old.church.kr/photo/list.php', count: 1 },
    ]);
    expect(r.posts).toEqual([
      {
        id: 's1',
        type: 'sermon',
        board: '주일설교',
        title: '사랑의 계명',
        date: '2026-12-07',
        url: 'http://old.church.kr/sermon/view.php?id=2',
        text: '요한복음 13장',
        videoUrl: 'https://www.youtube.com/watch?v=aaaaaaaaaaa',
        images: [],
      },
      {
        id: 's2',
        type: 'sermon',
        board: '주일설교',
        title: '믿음',
        date: null,
        url: 'http://old.church.kr/sermon/view.php?id=1',
        text: '히브리서 11장',
        videoUrl: null,
        images: [],
      },
      {
        id: 'g1',
        type: 'gallery',
        board: '교회앨범',
        title: '수련회',
        date: '2026-08-01',
        url: 'http://old.church.kr/photo/view.php?id=9',
        text: null,
        videoUrl: null,
        images: ['http://old.church.kr/data/camp1.jpg', 'http://old.church.kr/data/camp2.jpg'],
      },
    ]);
    expect(r.warnings).toEqual([]);
  });

  it('홈페이지가 안 열리면 알려 줄 문구로 실패', async () => {
    const { extractor } = setup();
    await expect(extractor.extract('http://none.church.kr/', noop)).rejects.toThrow(SiteExtractError);
  });

  it('AI 가 메뉴를 못 읽으면 실패', async () => {
    const { extractor } = setup(() => null);
    await expect(extractor.extract('http://old.church.kr/', noop)).rejects.toThrow('홈페이지 구조를 읽지 못했어요. 잠시 후 다시 시도해 주세요.');
  });
});
