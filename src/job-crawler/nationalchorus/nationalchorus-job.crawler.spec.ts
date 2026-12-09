import * as fs from 'fs';
import * as path from 'path';
import { NationalChorusNoticeClient, NationalChorusNoticeGateway } from './nationalchorus-notice.client';
import { NationalChorusJobCrawler } from './nationalchorus-job.crawler';
import { JobSourceSupport, NoticeRegistration } from '../source/job-source.support';

/**
 * 스펙 (사이트는 가짜 게이트웨이, 등록은 가짜 JobSourceSupport, 파서는 실제 픽스처):
 * 1) 2026-12-07: 1페이지 고정 글 "2027년도 신입단원 모집 공고"(727) 1건 → 본문 이미지 1장을 받아 images 로 등록 요청 (첨부 응시원서·과제곡은 받지 않음)
 *    - 단체명 국립합창단 · 주소 '서울 서초구 남부순환로 2406' · 상세 '예술의전당' · 대표 이미지(S3) · 본문 글 없음
 *    - 1페이지 일반 행이 그날보다 오래됐으므로 2페이지는 읽지 않는다
 * 2) 2026-11-25 의 "1차 직원 채용 공고" 는 대상이 아니다
 * 3) 이미 등록된 URL 은 skipped (상세·다운로드 안 함)
 * 4) 본문 이미지가 없으면 skipped
 * 5) 다운로드 실패는 failed 로 모이고 예외를 올리지 않는다
 * 6) 그날 글이 없으면 scanned 0
 * 7) 1페이지 일반 행이 모두 그날이면 2페이지를 읽고, 행이 없으면 멈춘다
 */
const fixture = (name: string) => fs.readFileSync(path.join(__dirname, '__fixtures__', name), 'utf8');
const page1 = fixture('list-2026-12-09-p1.html');
const page2 = fixture('list-2026-12-09-p2.html');
const URL_727 = 'http://nationalchorus.or.kr/notice-2/?vid=727';
const TITLE_727 = '2027년도 신입단원 모집 공고';
const IMAGE_727 =
  'http://nationalchorus.or.kr/wp-content/uploads/mangboard/2026/12/07/F1276_%EA%B5%AD%EB%A6%BD%ED%95%A9%EC%B0%BD%EB%8B%A8_2027%EB%85%84%EB%8F%84_%EC%8B%A0%EC%9E%85%EB%8B%A8%EC%9B%90_%EB%AA%A8%EC%A7%91_%EA%B3%B5%EA%B3%A0_261201.jpg';
const LOGO = 'https://artinfo.s3.ap-northeast-2.amazonaws.com/prod/upload/4637/images/20260118/original/8XIr5wFTrGj.1768738150855.png';

function build(opts: { existing?: number; downloadError?: string; pages?: Record<number, string>; detail?: Record<string, string> } = {}) {
  const calls = { list: [] as number[], detail: [] as string[], download: [] as string[], referers: [] as string[], registrations: [] as NoticeRegistration[] };
  const gateway: NationalChorusNoticeGateway = {
    fetchListPage: async page => {
      calls.list.push(page);
      return opts.pages?.[page] ?? (page === 1 ? page1 : page2);
    },
    fetchDetail: async row => {
      calls.detail.push(row.id);
      return opts.detail?.[row.id] ?? fixture(`detail-${row.id}.html`);
    },
    download: async (url, referer) => {
      calls.download.push(url);
      calls.referers.push(referer);
      if (opts.downloadError) throw new Error(opts.downloadError);
      return Buffer.from('jpg');
    },
  };
  const support = {
    findRegisteredJobId: async () => opts.existing ?? null,
    register: async (input: NoticeRegistration) => {
      calls.registrations.push(input);
      return {
        jobId: 999,
        title: input.title,
        url: input.url,
        attachment: `본문 이미지 ${input.images?.length ?? 0}장`,
        pageCount: input.images?.length ?? 0,
        majors: [],
      };
    },
  } as unknown as JobSourceSupport;
  return { crawler: new NationalChorusJobCrawler({} as NationalChorusNoticeClient, support, gateway), calls };
}

describe('NationalChorusJobCrawler', () => {
  it('그날 올라온 신입단원 모집 공고(고정 글)를 본문 이미지로 등록 요청한다', async () => {
    const { crawler, calls } = build();
    const summary = await crawler.crawl('2026-12-07');

    expect(summary).toMatchObject({ source: 'nationalchorus', sourceName: '국립합창단', date: '2026-12-07', scanned: 1, matched: 1, skipped: [], failed: [] });
    expect(summary.created).toEqual([{ jobId: 999, title: TITLE_727, url: URL_727, attachment: '본문 이미지 1장', pageCount: 1, majors: [] }]);
    expect(calls.list).toEqual([1]);
    expect(calls.detail).toEqual(['727']);
    expect(calls.download).toEqual([IMAGE_727]);
    expect(calls.referers).toEqual([URL_727]);
    expect(calls.registrations).toEqual([
      {
        source: 'nationalchorus',
        title: TITLE_727,
        url: URL_727,
        bodyText: '',
        images: [{ name: 'F1276_국립합창단_2027년도_신입단원_모집_공고_261201.jpg', buffer: Buffer.from('jpg') }],
        companyName: '국립합창단',
        address: '서울 서초구 남부순환로 2406',
        addressDetail: '예술의전당',
        imageUrl: LOGO,
        date: '2026-12-07',
      },
    ]);
  });

  it('직원 채용 공고는 대상이 아니다', async () => {
    const { crawler, calls } = build();
    expect(await crawler.crawl('2026-11-25')).toMatchObject({ scanned: 1, matched: 0, created: [] });
    expect(calls.detail).toEqual([]);
  });

  it('이미 등록된 공고는 건너뛴다', async () => {
    const { crawler, calls } = build({ existing: 123 });
    const summary = await crawler.crawl('2026-12-07');
    expect(summary.created).toEqual([]);
    expect(summary.skipped).toEqual([{ title: TITLE_727, url: URL_727, reason: '이미 등록됨 (job 123)' }]);
    expect(calls.detail).toEqual([]);
    expect(calls.download).toEqual([]);
  });

  it('본문 이미지가 없으면 건너뛴다', async () => {
    const noImage = fixture('detail-727.html').replace(/<img src="http:\/\/nationalchorus\.or\.kr\/wp-content\/uploads[^>]*>/g, '');
    const { crawler, calls } = build({ detail: { '727': noImage } });
    const summary = await crawler.crawl('2026-12-07');
    expect(summary.skipped).toEqual([{ title: TITLE_727, url: URL_727, reason: '공고문 이미지가 없음 (첨부 2개)' }]);
    expect(calls.download).toEqual([]);
  });

  it('다운로드가 실패하면 failed 에 담고 예외를 올리지 않는다', async () => {
    const { crawler } = build({ downloadError: '다운로드 실패: x' });
    const summary = await crawler.crawl('2026-12-07');
    expect(summary.created).toEqual([]);
    expect(summary.failed).toEqual([{ title: TITLE_727, url: URL_727, reason: '다운로드 실패: x' }]);
  });

  it('그날 올라온 글이 없으면 아무것도 하지 않는다', async () => {
    const { crawler, calls } = build();
    expect(await crawler.crawl('2026-12-09')).toMatchObject({ scanned: 0, matched: 0, created: [] });
    expect(calls.list).toEqual([1]);
  });

  it('1페이지 일반 행이 모두 그날이면 2페이지를 읽고, 행이 없으면 멈춘다', async () => {
    const allToday = page1.replace(/<span>\d{4}-\d{2}-\d{2}<\/span>/g, '<span>2026-12-07</span>');
    const { crawler, calls } = build({ pages: { 1: allToday, 2: page2 }, existing: 1 });
    const summary = await crawler.crawl('2026-12-07');
    expect(calls.list).toEqual([1, 2]);
    expect(summary.scanned).toBe(20);

    const { crawler: empty, calls: emptyCalls } = build({ pages: { 1: '<html><body>점검 중</body></html>' } });
    expect(await empty.crawl('2026-12-07')).toMatchObject({ scanned: 0 });
    expect(emptyCalls.list).toEqual([1]);
  });
});
