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

// JS 로 화면을 그리는 사이트: 바로 받으면 빈 껍데기, 크롬으로 그리면 SITE 와 같은 내용
const SPA_SHELL = `<html><head><script src="/static/js/main.js"></script></head><body><div id="root"></div></body></html>`;

function setup(gptAnswers?: ((system: string, user: string) => Record<string, unknown> | null) | null, opts: { chrome?: boolean } = {}) {
  const fetcher = {
    fetchPage: jest.fn((url: string) => {
      if (url.includes('spa.church.kr')) return Promise.resolve({ url, html: SPA_SHELL });
      return Promise.resolve(SITE[url] ? { url, html: SITE[url] } : null);
    }),
  };
  const session = {
    render: jest.fn((url: string) => {
      const html = SITE[url.replace('spa.church.kr', 'old.church.kr')];
      return Promise.resolve(html ? { url, html: html.replace(/old\.church\.kr/g, 'spa.church.kr') } : null);
    }),
    close: jest.fn(() => Promise.resolve()),
  };
  const renderer = { open: jest.fn(() => Promise.resolve(opts.chrome === false ? null : session)) };
  const gpt = {
    json: jest.fn((system: string, user: string) => {
      if (gptAnswers !== undefined && gptAnswers !== null) return Promise.resolve(gptAnswers(system, user));
      if (system === PLAN_PROMPT) {
        return Promise.resolve({
          infoLinks: [1, 99],
          banners: [1, 1, 50],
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
          tagline: '말씀으로 서는 교회',
          visions: [{ title: '예배', description: '하나님께 드리는 예배' }, { description: '제목 없음' }],
          histories: [{ year: 2012, title: '교회 설립' }],
          transportations: [{ tag: '지하철', title: '4호선 산본역', description: '도보 5분' }, { title: '종류 없음' }],
          staffs: [{ name: '김전도', role: '전도사' }],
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
  return { extractor: new SiteExtractor(fetcher as never, gpt as never, renderer as never), fetcher, gpt, renderer, session };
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
      tagline: '말씀으로 서는 교회',
      visions: [{ title: '예배', description: '하나님께 드리는 예배' }],
      histories: [{ year: '2012', title: '교회 설립', description: null }],
      transportations: [
        { tag: '지하철', title: '4호선 산본역', description: '도보 5분' },
        { tag: '기타', title: '종류 없음', description: null },
      ],
      staffs: [{ name: '김전도', role: '전도사' }],
      // 홈 사진 목록 1번(main.jpg), 겹친 번호·없는 번호는 버린다
      banners: ['http://old.church.kr/img/main.jpg'],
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

  it('보통 사이트는 크롬을 열지 않는다', async () => {
    const { extractor, renderer } = setup();
    await extractor.extract('http://old.church.kr/', noop);
    expect(renderer.open).not.toHaveBeenCalled();
  });

  it('JS 로 그리는 사이트(SPA)는 크롬으로 그려 모든 페이지를 읽고, 끝나면 브라우저를 닫는다', async () => {
    const { extractor, renderer, session } = setup();
    const r = await extractor.extract('http://spa.church.kr/', noop);

    expect(renderer.open).toHaveBeenCalledTimes(1);
    expect(r.info.pastorName).toBe('홍길동');
    expect(r.posts.map(p => [p.id, p.title, p.url])).toEqual([
      ['s1', '사랑의 계명', 'http://spa.church.kr/sermon/view.php?id=2'],
      ['s2', '믿음', 'http://spa.church.kr/sermon/view.php?id=1'],
      ['g1', '수련회', 'http://spa.church.kr/photo/view.php?id=9'],
    ]);
    expect(r.posts[0].text).toBe('요한복음 13장');
    expect(session.render).toHaveBeenCalledWith('http://spa.church.kr/sermon/view.php?id=2');
    expect(session.close).toHaveBeenCalledTimes(1);
  });

  it('SPA 인데 크롬을 쓸 수 없으면 메뉴를 못 찾았다고 실패', async () => {
    const { extractor } = setup(undefined, { chrome: false });
    await expect(extractor.extract('http://spa.church.kr/', noop)).rejects.toThrow(
      '홈페이지 메뉴를 찾지 못했어요. 메뉴가 링크가 아닌 방식으로 만들어진 사이트일 수 있어요.',
    );
  });

  it('SPA 를 읽다가 실패해도 브라우저는 닫는다', async () => {
    const { extractor, session } = setup(() => null);
    await expect(extractor.extract('http://spa.church.kr/', noop)).rejects.toThrow('홈페이지 구조를 읽지 못했어요. 잠시 후 다시 시도해 주세요.');
    expect(session.close).toHaveBeenCalledTimes(1);
  });

  it('게시판 목록을 끝까지 넘기며 모두 읽고, 남은 시간을 진행 상황에 보여 준다', async () => {
    // 목록 5쪽(예전 한도 3쪽보다 많다), 쪽마다 글 1개. 링크 1 = 글, 링크 2 = 다음 쪽
    for (let n = 1; n <= 5; n++) {
      const next = n < 5 ? `<a href="/sermon/list.php?page=${n + 1}">다음</a>` : '';
      SITE[`http://long.church.kr/sermon/list.php${n === 1 ? '' : `?page=${n}`}`] =
        `<html><body><a href="/sermon/view.php?id=${n}">설교 ${n}</a>${next}</body></html>`;
      SITE[`http://long.church.kr/sermon/view.php?id=${n}`] = `<html><body><p>본문 ${n}</p></body></html>`;
    }
    SITE['http://long.church.kr/'] = `<html><body><a href="/sermon/list.php">설교</a></body></html>`;
    const { extractor, gpt } = setup((system, user) => {
      if (system === PLAN_PROMPT) return { infoLinks: [], boards: [{ link: 1, type: 'sermon', name: '설교' }] };
      if (system === LIST_PROMPT) return { posts: [{ link: 1, date: null }], nextPageLink: user.includes('다음') ? 2 : null };
      return null;
    });
    const messages: string[] = [];
    const r = await extractor.extract('http://long.church.kr/', m => {
      messages.push(m);
      return Promise.resolve();
    });

    expect(r.posts.map(p => p.title)).toEqual(['설교 1', '설교 2', '설교 3', '설교 4', '설교 5']);
    // 목록 AI 는 첫 쪽만: 2~5쪽은 첫 쪽에서 배운 글 주소 모양(view.php?id=n)과 쪽 주소 규칙(page=n)으로 읽는다
    expect(gpt.json.mock.calls.filter(([system]) => system === LIST_PROMPT)).toHaveLength(1);
    expect(messages).toContain('설교 게시판 (1/1) 글 목록 확인 중 · 5쪽 · 지금까지 4개');
    expect(messages).toContain('글 5개를 찾았어요 · 읽는 중 0/5 · 1분 안에 끝나요');
    expect(messages).toContain('설교 글 읽는 중 · 5/5 · 1분 안에 끝나요');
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
