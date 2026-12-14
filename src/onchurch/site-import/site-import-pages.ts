import { RECOMMENDED_SITE_DESIGN } from '@/onchurch/church/application/service/onchurch-site-design';
import { SiteApplyResult } from '@/onchurch/site-import/site-import.types';

/**
 * 가져온 내용이 들어간 페이지는 공개 사이트에서 바로 보이게 켜고, 홈 섹션 디자인은 추천(베스트) 조합으로 맞춘다.
 *  - pages: 메뉴에서 켤 페이지 id(enabled_pages)
 *  - sections: 홈에서 보이게 할 섹션 키(hide:<키> 를 지운다)와 그 섹션의 추천 디자인
 */
export function importedPages(outcome: SiteApplyResult): { pages: string[]; sections: Record<string, string> } {
  const pages: string[] = [];
  const keys: string[] = [];
  const add = (page: string | null, section: string) => {
    if (page && !pages.includes(page)) pages.push(page);
    if (!keys.includes(section)) keys.push(section);
  };
  if (outcome.sermons > 0) add('sermons', 'sermons');
  if (outcome.notices > 0) add('notices', 'news');
  if (outcome.galleries > 0) add('gallery', 'gallery');
  if (outcome.info.includes('pastor')) add('about', 'pastor');
  if (outcome.info.includes('worships')) add('worship', 'worship');
  // 교회 소개 안의 탭(비전·연혁·섬기는 사람들)은 about-<탭> 으로 켠다.
  for (const [field, tab] of [
    ['vision', 'about-vision'],
    ['history', 'about-history'],
    ['staff', 'about-staff'],
  ] as const) {
    if (!outcome.info.includes(field)) continue;
    add('about', 'pastor');
    add(tab, 'pastor');
  }
  if (outcome.info.includes('banners')) add(null, 'banner');
  // 오시는 길 페이지는 늘 켜져 있다. 홈의 '오시는 길' 섹션만 맞춘다.
  if (outcome.info.some(f => f === 'address' || f === 'phone' || f === 'email' || f === 'directions')) add(null, 'visit');
  const sections: Record<string, string> = {};
  for (const key of keys) {
    const design = RECOMMENDED_SITE_DESIGN.sections[key];
    if (design) sections[key] = design;
  }
  return { pages, sections };
}

/**
 * 교회 enabled_pages 에 페이지를 켜고 그 섹션의 홈 숨김(hide:<키>)을 지운다.
 * 빈 목록은 '전부 켜짐'이라 그대로 둔다(숨김 항목도 없다). 순서는 유지하고 새 페이지는 뒤에 붙인다.
 */
export function openInEnabledPages(current: string[], pages: string[], sectionKeys: string[]): string[] {
  if (current.length === 0) return current;
  const hidden = new Set(sectionKeys.map(k => `hide:${k}`));
  const next = current.filter(p => !hidden.has(p));
  for (const p of pages) if (!next.includes(p)) next.push(p);
  return next;
}
