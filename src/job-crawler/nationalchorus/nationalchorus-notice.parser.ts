import * as cheerio from 'cheerio';
import { jobCrawlerConfig } from '../job-crawler.config';
import { isRecruitmentTitle } from '../source/title-filter';

export interface NationalChorusNoticeRow {
  id: string;
  title: string;
  registeredAt: string;
  /** 상단 고정 글 (1페이지에만 나오고 날짜 순서와 무관하다) */
  pinned: boolean;
  url: string;
}

export interface NationalChorusNoticeImage {
  url: string;
  name: string;
}

const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
const DATE = /\b\d{4}-\d{2}-\d{2}\b/;

const boardUrl = () => new URL(jobCrawlerConfig.nationalchorus.boardPath, jobCrawlerConfig.nationalchorus.origin);

export function isNationalChorusRecruitment(title: string): boolean {
  const { titleKeywords, excludedTitleKeywords } = jobCrawlerConfig.nationalchorus;
  return isRecruitmentTitle(title, titleKeywords, excludedTitleKeywords);
}

/** 목록 표의 각 행: 제목 링크(?vid=)의 title 속성 "[분류] 제목" 과 등록일 칸 */
export function parseNationalChorusNoticeList(html: string): NationalChorusNoticeRow[] {
  const $ = cheerio.load(html);
  const rows: NationalChorusNoticeRow[] = [];
  $('tbody tr[id^="mb_notice_new_tr_"]').each((_, tr) => {
    const link = $(tr).find('a[href*="vid="]').first();
    const id = /[?&]vid=(\d+)/.exec(link.attr('href') ?? '')?.[1];
    const title = clean((link.attr('title') ?? link.text()).replace(/^\s*\[[^\]]*\]/, ''));
    const registeredAt = $(tr)
      .find('td')
      .toArray()
      .map(td => clean($(td).text()))
      .find(text => DATE.test(text) && text.length === 10);
    if (!id || !title || !registeredAt) return;
    const url = boardUrl();
    url.searchParams.set('vid', id);
    rows.push({ id, title, registeredAt, pinned: $(tr).hasClass('mb-notice'), url: url.href });
  });
  return rows;
}

const isHidden = (style?: string) => /color:\s*(rgb\(\s*255,\s*255,\s*255\s*\)|#fff(fff)?\b|white)/i.test(style ?? '');

/** 상세: 제목·등록일, 본문 이미지(공고문), 첨부 이름. 본문 글은 흰 글씨(검색용)와 링크·'(링크 이동)' 안내를 뺀 나머지 */
export function parseNationalChorusNoticeDetail(html: string) {
  const $ = cheerio.load(html);
  const titleCells = $('#mb_notice_new_tr_title td span');
  const title = clean(titleCells.first().text());
  const registeredAt = titleCells.last().text().match(DATE)?.[0] ?? '';
  const content = $('#mb_notice_new_tr_content td').first();
  const origin = new URL(jobCrawlerConfig.nationalchorus.origin).origin;

  const images: NationalChorusNoticeImage[] = content
    .find('img[src]')
    .toArray()
    .flatMap(img => {
      const url = new URL($(img).attr('src') ?? '', origin);
      if (url.origin !== origin || !url.pathname.startsWith('/wp-content/uploads/')) return [];
      return [{ url: url.href, name: decodeURIComponent(url.pathname.split('/').pop() ?? '') }];
    });
  const attachments = $('#mb_notice_new_tr_file_download a.file-download')
    .toArray()
    .map(link => /sendBoardFileData\(\d+,\s*'([^']*)'\)/.exec($(link).attr('onclick') ?? '')?.[1] ?? '')
    .filter(Boolean);

  content
    .find('[style]')
    .filter((_, el) => isHidden($(el).attr('style')))
    .remove();
  content.find('a').remove();
  content.find('br').replaceWith('\n');
  content.find('p, div, li, tr').append('\n');
  const bodyText = content
    .text()
    .split('\n')
    .map(line => clean(line.replace(/\(링크\s*이동\)/g, '')))
    .filter(Boolean)
    .join('\n');
  return { title, registeredAt, bodyText, images, attachments };
}
