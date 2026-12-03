import * as fs from 'fs';
import * as path from 'path';
import { JobSourceSupport, NoticeRegistration } from '../source/job-source.support';
import { GongjuNoticeClient, GongjuNoticeGateway } from './gongju-notice.client';
import { GongjuPhilharmonicJobCrawler } from './gongju-philharmonic-job.crawler';

/**
 * 스펙 (사이트는 가짜 게이트웨이, 등록·로고 업로드는 가짜 JobSourceSupport, 목록·상세는 실제 픽스처):
 * 1) 2026-11-30 "… 단원 추가 채용 공고" 1건 → PDF 공고문 다운로드 → 등록 요청. 더 오래된 행이 있으므로 2페이지는 읽지 않는다
 * 2) 이미 등록된 URL 은 skipped · 그날 글이 없으면 0건 · 다운로드 실패는 failed
 * 3) 합격자·면접전형 공고는 대상이 아니고 채용 공고만 대상이다
 * 4) 1페이지가 모두 그날이면 2페이지를 읽고, 행이 없으면 멈춘다
 */
const fixture = (name: string) => fs.readFileSync(path.join(__dirname, '__fixtures__', name), 'utf8');
const page1 = fixture('list-2026-12-01-p1.html');
const EMPTY = '<html><body></body></html>';
const LOGO = 'https://cdn.example.com/logo/gongju.png';
const ID = 'B000000333653Gf0hC2h';
const URL = 'https://www.gongju.go.kr/bbs/BBSMSTR_000000000730/view.do?nttId=B000000333653Gf0hC2h';
const TITLE = '2026년 하반기 공주시충남교향악단 단원 추가 채용 공고';
const FILE = '[공고문] 2026년 하반기 공주시충남교향악단 단원 채용 공고.pdf';

function build(opts: { existing?: number; downloadError?: string; page1?: string } = {}) {
  const calls = { list: [] as number[], detail: [] as string[], download: [] as string[], logo: [] as string[], registrations: [] as NoticeRegistration[] };
  const gateway: GongjuNoticeGateway = {
    fetchListPage: async page => {
      calls.list.push(page);
      return page === 1 ? (opts.page1 ?? page1) : EMPTY;
    },
    fetchDetail: async id => {
      calls.detail.push(id);
      return fixture('detail-B000000333653Gf0hC2h.html');
    },
    downloadAttachment: async att => {
      calls.download.push(att.name);
      if (opts.downloadError) throw new Error(opts.downloadError);
      return Buffer.from('pdf');
    },
  };
  const support = {
    findRegisteredJobId: async () => opts.existing ?? null,
    logoUrl: async (source: string, file: string) => {
      calls.logo.push(`${source}:${file}`);
      return LOGO;
    },
    register: async (input: NoticeRegistration) => {
      calls.registrations.push(input);
      return { jobId: 999, title: input.title, url: input.url, attachment: input.file?.name, pageCount: 2, majors: ['VIOLIN'] };
    },
  } as unknown as JobSourceSupport;
  return { crawler: new GongjuPhilharmonicJobCrawler({} as GongjuNoticeClient, support, gateway), calls };
}

describe('GongjuPhilharmonicJobCrawler', () => {
  it('그날 채용 공고 1건의 PDF 공고문을 내려받아 등록을 요청한다', async () => {
    const { crawler, calls } = build();
    const summary = await crawler.crawl('2026-11-30');
    expect(summary).toMatchObject({ source: 'gongju', sourceName: '충남교향악단', scanned: 1, matched: 1, skipped: [], failed: [] });
    expect(summary.created).toHaveLength(1);
    expect(calls.list).toEqual([1]);
    expect(calls.detail).toEqual([ID]);
    expect(calls.download).toEqual([FILE]);
    expect(calls.logo).toEqual(['gongju:assets/job-crawler/gongju.png']);
    expect(calls.registrations[0]).toMatchObject({
      source: 'gongju',
      title: TITLE,
      url: URL,
      file: { name: FILE, buffer: Buffer.from('pdf') },
      companyName: '충남교향악단',
      address: '충남 공주시 봉황로 1',
      addressDetail: '충남교향악단',
      imageUrl: LOGO,
      date: '2026-11-30',
    });
  });

  it('이미 등록된 공고는 건너뛴다', async () => {
    const { crawler, calls } = build({ existing: 5 });
    expect((await crawler.crawl('2026-11-30')).skipped).toEqual([{ title: TITLE, url: URL, reason: '이미 등록됨 (job 5)' }]);
    expect(calls.download).toEqual([]);
  });

  it('그날 글이 없으면 아무것도 하지 않는다', async () => {
    const { crawler, calls } = build();
    expect(await crawler.crawl('2026-12-01')).toMatchObject({ scanned: 0, matched: 0, created: [] });
    expect(calls.list).toEqual([1]);
  });

  it('다운로드 실패는 failed 에 담는다', async () => {
    const { crawler, calls } = build({ downloadError: '첨부파일 다운로드 실패' });
    expect((await crawler.crawl('2026-11-30')).failed).toEqual([{ title: TITLE, url: URL, reason: '첨부파일 다운로드 실패' }]);
    expect(calls.registrations).toEqual([]);
  });

  it.each([
    ['2026-10-01', 0],
    ['2026-09-15', 0],
    ['2026-08-14', 1],
    ['2026-06-23', 1],
    ['2026-01-20', 0],
  ])('%s 글 1건 중 대상은 %i건', async (date, matched) => {
    expect(await build().crawler.crawl(date)).toMatchObject({ scanned: 1, matched });
  });

  it('1페이지가 모두 그날이면 2페이지를 읽고, 행이 없으면 멈춘다', async () => {
    const { crawler, calls } = build({ page1: page1.replace(/(class="regDate">)\d{4}-\d{2}-\d{2}/g, '$12026-11-30') });
    expect(await crawler.crawl('2026-11-30')).toMatchObject({ scanned: 10, matched: 3 });
    expect(calls.list).toEqual([1, 2]);
  });
});
