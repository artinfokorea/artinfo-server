import * as cheerio from 'cheerio';

export interface GongjuNoticeRow {
  /** 게시글 번호 (nttId, 예: B000000333653Gf0hC2h — 숫자가 아니라 영문이 섞인다) */
  id: string;
  title: string;
  /** 등록일 YYYY-MM-DD */
  registeredAt: string;
  /** 번호 칸이 숫자가 아닌 상단 고정 글 (2026-12 기준 없지만 대비) */
  pinned: boolean;
  /** 상세 페이지 절대 URL (recruitSiteUrl · 중복 판정 키) */
  url: string;
}

export interface GongjuAttachment {
  /** 사용자에게 보이는 파일명 (확장자 포함) */
  name: string;
  /** 소문자 확장자 (점 제외) */
  ext: string;
  /** 다운로드 절대 URL (/cmm/fms/FileDown.do?atchFileId=&fileSn=) */
  url: string;
}

export interface GongjuNoticeDetail {
  title: string;
  department: string;
  /** 등록일 YYYY-MM-DD */
  registeredAt: string;
  /** 본문 텍스트 (줄바꿈은 \n) */
  bodyText: string;
  attachments: GongjuAttachment[];
}

export const GONGJU_ORIGIN = 'https://www.gongju.go.kr';
export const GONGJU_BOARD_PATH = '/bbs/BBSMSTR_000000000730';

export function gongjuDetailUrl(id: string, origin = GONGJU_ORIGIN, boardPath = GONGJU_BOARD_PATH): string {
  return `${origin}${boardPath}/view.do?nttId=${id}`;
}

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * 목록 (tbody tr: 번호 · td.subject a[onclick="fn_search_detail('{nttId}')"] · 작성자 · 조회수 · td.regDate · 첨부).
 * 첨부 칸의 상세 링크는 첨부가 둘 이상인 글에만 있으므로 nttId 는 제목 링크에서 읽는다.
 */
export function parseGongjuNoticeList(html: string, origin = GONGJU_ORIGIN, boardPath = GONGJU_BOARD_PATH): GongjuNoticeRow[] {
  const $ = cheerio.load(html);
  const rows: GongjuNoticeRow[] = [];
  $('table tbody tr').each((_, tr) => {
    const link = $(tr).find('td.subject a').first();
    const id = /fn_search_detail\('(\w+)'\)/.exec(link.attr('onclick') ?? '')?.[1];
    const registeredAt = clean($(tr).find('td.regDate').text());
    if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(registeredAt)) return;
    rows.push({
      id,
      title: clean(link.text()),
      registeredAt,
      pinned: !/^\d+$/.test(clean($(tr).find('td').first().text())),
      url: gongjuDetailUrl(id, origin, boardPath),
    });
  });
  return rows;
}

/**
 * 상세: 제목 h2.bbs--view--tit(안의 span 은 '새글' 표시) · 메타 span 의 <i> 가 이름표 · 본문 .bbs--view--content ·
 * 첨부 .bbs--view--file a.btn-on-ico[href="javascript:fn_egov_downFile('{atchFileId}','{fileSn}')"] — 글자가 '파일명 [크기]'.
 * btn-on-ico 가 아닌 링크는 같은 파일의 '내려받기'·'바로보기' 다.
 */
export function parseGongjuNoticeDetail(html: string, origin = GONGJU_ORIGIN): GongjuNoticeDetail {
  const $ = cheerio.load(html);
  const heading = $('.bbs--view--tit').first();
  heading.find('span').remove();
  const meta = (label: string) => {
    const tag = $('span > i')
      .filter((_, i) => clean($(i).text()) === label)
      .first();
    return clean(tag.parent().text()).slice(label.length).trim();
  };

  const body = $('.bbs--view--content').first();
  body.find('br').replaceWith('\n');
  body.find('p, div').each((_, el) => {
    $(el).append('\n');
  });
  const bodyText = body
    .text()
    .split('\n')
    .map(clean)
    .filter((line, i, arr) => line.length > 0 || (i > 0 && arr[i - 1].length > 0))
    .join('\n')
    .trim();

  const attachments: GongjuAttachment[] = [];
  $('.bbs--view--file a.btn-on-ico[href*="fn_egov_downFile"]').each((_, a) => {
    const ids = /fn_egov_downFile\('([^']+)'\s*,\s*'([^']+)'\)/.exec($(a).attr('href') ?? '');
    const name = clean($(a).text()).replace(/\s*\[[\d.,]+\s*[KMG]?B\]$/i, '');
    if (!ids || !name) return;
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
    attachments.push({ name, ext, url: `${origin}/cmm/fms/FileDown.do?atchFileId=${ids[1]}&fileSn=${ids[2]}` });
  });

  return { title: clean(heading.text()), department: meta('작성자'), registeredAt: meta('등록일'), bodyText, attachments };
}

/**
 * 공고문 첨부를 고른다. 다른 소스와 달리 공고문이 PDF 이고 HWPX 는 제출 서식·고지문이라 확장자보다 이름을 먼저 본다:
 * 이름(공백 제거)에 '공고' 가 든 문서 → 서식·고지·악보가 아닌 문서. 각각 HWPX/HWP 가 PDF 보다 먼저다.
 * 서식·악보뿐이면 고르지 않는다 (공고문 대신 서식이 등록되지 않게).
 */
export function pickGongjuNoticeAttachment(attachments: GongjuAttachment[]): GongjuAttachment | undefined {
  const compact = (a: GongjuAttachment) => a.name.replace(/\s+/g, '');
  const documents = [...attachments.filter(a => ['hwpx', 'hwp'].includes(a.ext)), ...attachments.filter(a => a.ext === 'pdf')];
  const candidates = documents.filter(a => !/서식|지원서|응시|제출서류|반환|악보|과제곡|지정곡|excerpt/i.test(compact(a)));
  return candidates.find(a => compact(a).includes('공고')) ?? candidates[0];
}
