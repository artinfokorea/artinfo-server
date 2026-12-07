import * as cheerio from 'cheerio';
import { jobCrawlerConfig } from '../job-crawler.config';
import { isRecruitmentTitle } from '../source/title-filter';

const { listUrl, companyName, youthCompanyName } = jobCrawlerConfig.uijeongbu;

export interface UijeongbuNoticeRow {
  url: string;
  title: string;
  registeredAt: string;
}

const clean = (value: string) => value.replace(/\s+/g, ' ').trim();

export function uijeongbuRecruitingCompany(title: string): string | undefined {
  const recruitment = ['모집', '채용', '선발'];
  const excluded = ['면접', '결과', '심사일정'];
  if (isRecruitmentTitle(title, [companyName, recruitment], excluded)) return companyName;
  if (isRecruitmentTitle(title, [youthCompanyName, recruitment], [...excluded, '단원'])) return youthCompanyName;
  return undefined;
}

export function parseUijeongbuNoticeList(html: string): UijeongbuNoticeRow[] {
  const $ = cheerio.load(html);
  const rows: UijeongbuNoticeRow[] = [];
  $('.educat1 > a[href]').each((_, link) => {
    const match = /^community_4_D\.php\?MAINCODE=(\d+)$/.exec($(link).attr('href') ?? '');
    const title = clean($(link).find('li').first().text());
    const registeredAt = $(link).find('li').eq(1).text().match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
    if (match && title && registeredAt) rows.push({ url: new URL(match[0], listUrl).href, title, registeredAt });
  });
  return rows;
}

function noticeAsset(href?: string) {
  if (!href) return undefined;
  const url = new URL(href, listUrl);
  if (url.origin !== new URL(listUrl).origin || !url.pathname.startsWith('/upfiles/')) return undefined;
  const name = url.pathname.split('/').pop() ?? '';
  return { url: url.href, name, ext: name.split('.').pop()?.toLowerCase() };
}

export function parseUijeongbuNoticeDetail(html: string) {
  const $ = cheerio.load(html);
  const content = $('.contents_veiw').first();
  const attachments = $('.community a[href]')
    .toArray()
    .flatMap(link => {
      const asset = noticeAsset($(link).attr('href'));
      return asset ? [{ ...asset, name: clean($(link).text()) || asset.name }] : [];
    });
  const images = content
    .find('img[src]')
    .toArray()
    .flatMap(img => {
      const asset = noticeAsset($(img).attr('src'));
      return asset && /^(jpe?g|png|webp|gif)$/i.test(asset.ext ?? '') ? [asset] : [];
    });
  content.find('br').replaceWith('\n');
  content.find('p, div, li, tr').append('\n');
  const bodyText = content.text().split('\n').map(clean).filter(Boolean).join('\n');
  return { title: clean($('.community li').first().text()), bodyText, attachments, images };
}
