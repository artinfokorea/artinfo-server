import { createHmac, timingSafeEqual } from 'crypto';

/**
 * 교회 자료 내보내기 — 표(CSV)와 첨부 파일을 ZIP 하나로 묶을 때 쓰는 순수 함수와 표 목록.
 * 표는 교회가 직접 입력·운영하는 자료만 담는다. 비밀번호·로그인 토큰·마스터 메모 같은 운영용 값은 넣지 않는다.
 */

export type ExportRow = Record<string, unknown>;

export type ExportTable = {
  /** ZIP 안 CSV 파일 이름이자 첨부 파일 폴더 이름 */
  name: string;
  /** $1 = 교회 id */
  sql: string;
};

const S3_HOST = 'artinfo.s3.ap-northeast-2.amazonaws.com';
const S3_URL_PATTERN = /https:\/\/artinfo\.s3\.ap-northeast-2\.amazonaws\.com\/[^\s"'<>()\\]+/g;

/** 표마다 공통으로 빼는 열 — 교회 id 는 모두 같고, 삭제 시각은 지운 행을 빼므로 늘 비어 있다. */
const OMIT_COLUMNS = new Set(['church_id', 'deleted_at']);

const live = (table: string, extra = '') => `SELECT t.*${extra ? `, ${extra}` : ''} FROM ${table} t`;
const saintName = `(SELECT s.name FROM onchurch_saints s WHERE s.id = t.saint_id) AS saint_name`;
const where = `WHERE t.church_id = $1 AND t.deleted_at IS NULL ORDER BY t.id`;

export const EXPORT_TABLES: ExportTable[] = [
  {
    name: '교회 정보',
    sql: `SELECT id, slug, name, eng, tagline, phone, email, address, representative, business_no, logo_url, youtube_url, instagram_url,
            custom_domain, live_url, site_lang, site_template, is_published, first_published_at, created_at
          FROM onchurch_churches WHERE id = $1`,
  },
  { name: '담임목사', sql: `${live('onchurch_pastors')} ${where}` },
  { name: '교역자 및 직원', sql: `${live('onchurch_staffs')} ${where}` },
  { name: '교회 연혁', sql: `${live('onchurch_histories')} ${where}` },
  { name: '교회 비전', sql: `${live('onchurch_visions')} ${where}` },
  { name: '예배 시간', sql: `${live('onchurch_worship_services')} ${where}` },
  { name: '예배 순서', sql: `${live('onchurch_worship_orders')} ${where}` },
  { name: '배너', sql: `${live('onchurch_banners')} ${where}` },
  { name: '오시는 길', sql: `${live('onchurch_transportations')} ${where}` },
  {
    name: '설교',
    sql: `${live('onchurch_sermons', '(SELECT c.name FROM onchurch_sermon_series c WHERE c.id = t.series_id) AS series_name')} ${where}`,
  },
  { name: '설교 시리즈', sql: `${live('onchurch_sermon_series')} ${where}` },
  { name: '공지', sql: `${live('onchurch_notices')} ${where}` },
  { name: '공지 분류', sql: `${live('onchurch_notice_categories')} ${where}` },
  { name: '주보', sql: `${live('onchurch_bulletins')} ${where}` },
  { name: '일정', sql: `${live('onchurch_events')} ${where}` },
  {
    name: '갤러리',
    sql: `${live('onchurch_galleries', '(SELECT c.name FROM onchurch_gallery_categories c WHERE c.id = t.category_id) AS category_name')} ${where}`,
  },
  { name: '갤러리 분류', sql: `${live('onchurch_gallery_categories')} ${where}` },
  { name: '추가 페이지', sql: `${live('onchurch_custom_pages')} ${where}` },
  { name: '커뮤니티 글', sql: `${live('onchurch_community_posts')} ${where}` },
  { name: '커뮤니티 댓글', sql: `${live('onchurch_community_comments')} ${where}` },
  { name: '커뮤니티 분류', sql: `${live('onchurch_community_categories')} ${where}` },
  {
    name: '홈페이지 회원',
    sql: `SELECT t.id, t.login_id, t.name, t.phone, t.role, t.marketing_consent, t.created_at
          FROM onchurch_users t ${where}`,
  },
  { name: '성도 명부', sql: `${live('onchurch_saints')} ${where}` },
  {
    name: '성도 가족 관계',
    sql: `${live('onchurch_saint_relations', `${saintName}, (SELECT s.name FROM onchurch_saints s WHERE s.id = t.related_saint_id) AS related_saint_name`)} ${where}`,
  },
  { name: '성도 기도 제목', sql: `${live('onchurch_saint_prayers', saintName)} ${where}` },
  { name: '성도 태그', sql: `${live('onchurch_saint_tags')} ${where}` },
  {
    name: '성도별 태그',
    sql: `${live('onchurch_saint_tag_links', `${saintName}, (SELECT g.name FROM onchurch_saint_tags g WHERE g.id = t.tag_id) AS tag_name`)} ${where}`,
  },
  { name: '출석', sql: `${live('onchurch_attendances', saintName)} ${where}` },
  { name: '심방', sql: `${live('onchurch_visitations')} ${where}` },
  { name: '심방 종류', sql: `${live('onchurch_visitation_types')} ${where}` },
];

/** 자주 나오는 열 이름을 한국어로. 목록에 없는 열은 원래 이름 그대로 둔다. */
const HEADERS: Record<string, string> = {
  id: '번호',
  name: '이름',
  eng: '영문 이름',
  slug: '주소',
  title: '제목',
  summary: '요약',
  content: '내용',
  description: '설명',
  message: '인사말',
  long_message: '긴 인사말',
  memo: '메모',
  phone: '전화번호',
  email: '이메일',
  address: '주소지',
  role: '직분·역할',
  area: '담당',
  position: '직분',
  gender: '성별',
  birth_date: '생년월일',
  ordination_date: '임직일',
  faith_level: '신앙 단계',
  is_favorite: '즐겨찾기',
  photo_url: '사진',
  photo_urls: '사진들',
  image_url: '이미지',
  image_urls: '이미지들',
  logo_url: '로고',
  video_url: '영상 주소',
  thumbnail_url: '썸네일',
  bulletin_url: '주보 파일',
  link_url: '연결 주소',
  attachments: '첨부 파일',
  youtube_url: '유튜브',
  instagram_url: '인스타그램',
  live_url: '실시간 예배 주소',
  custom_domain: '자체 도메인',
  tagline: '한 줄 소개',
  representative: '대표자',
  business_no: '고유번호',
  site_lang: '사이트 언어',
  site_template: '디자인',
  is_published: '공개 여부',
  first_published_at: '처음 공개한 날',
  date: '날짜',
  year: '연도',
  time: '시간',
  start_at: '시작',
  end_at: '종료',
  is_all_day: '종일',
  location: '장소',
  pastor: '설교자',
  duration: '길이',
  series_name: '시리즈',
  category: '분류',
  category_name: '분류',
  author: '작성자',
  author_name: '작성자',
  is_pinned: '상단 고정',
  published_at: '게시일',
  seq_no: '글 번호',
  service_date: '예배일',
  issue_no: '호수',
  service_type: '예배',
  saint_name: '성도 이름',
  related_saint_name: '관계된 성도',
  relation: '관계',
  tag_name: '태그',
  visit_date: '심방일',
  minister: '심방자',
  participants: '함께한 사람',
  type: '종류',
  login_id: '아이디',
  marketing_consent: '마케팅 수신 동의',
  sort_order: '순서',
  is_active: '보이기',
  is_featured: '대표',
  visibility: '공개 범위',
  saint_id: '성도 번호',
  related_saint_id: '관계된 성도 번호',
  series_id: '시리즈 번호',
  category_id: '분류 번호',
  tag_id: '태그 번호',
  post_id: '글 번호',
  author_id: '작성자 번호',
  batch_id: '함께 올린 묶음',
  template_id: '양식',
  report_count: '신고 수',
  is_hidden: '숨김',
  photo_ratio: '사진 비율',
  grad: '배경',
  worship_order: '예배 순서',
  worship_services: '예배 안내',
  staff: '섬기는 분',
  news: '교회 소식',
  volunteers: '봉사자',
  cover_verse: '표지 말씀',
  cover_verse_ref: '표지 말씀 구절',
  location_image_url: '약도 이미지',
  blocks: '페이지 내용',
  no: '순번',
  item: '순서',
  leader: '맡은 이',
  tag: '구분',
  meta: '장소·안내',
  icon: '아이콘',
  ko: '비전',
  en: '영문',
  is_all: '전체 분류',
  created_at: '등록일',
  updated_at: '수정일',
};

const pad = (n: number) => String(n).padStart(2, '0');

function formatDate(d: Date): string {
  // DATE 열은 자정(UTC)으로 읽히므로 날짜만, 나머지는 한국 시간으로 적는다.
  if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0) {
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const k = new Date(d.getTime() + 9 * 3600_000);
  return `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())} ${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}:${pad(k.getUTCSeconds())}`;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return formatDate(value);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function csvCell(value: unknown): string {
  let text = cellText(value);
  // 엑셀이 =, +, -, @ 로 시작하는 값을 수식으로 실행하지 않게 한다. (전화번호 같은 숫자-숫자는 그대로)
  if (/^[=+@]/.test(text) || /^-[^\d]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 엑셀에서 바로 열리는 CSV (UTF-8 BOM, CRLF). */
export function buildExportCsv(rows: ExportRow[]): string {
  if (rows.length === 0) return '﻿자료 없음\r\n';
  const columns = Object.keys(rows[0]).filter(c => !OMIT_COLUMNS.has(c));
  const lines = [columns.map(c => csvCell(HEADERS[c] ?? c)).join(',')];
  for (const row of rows) lines.push(columns.map(c => csvCell(row[c])).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** 행 안 어디에 있든(문자열·JSON) 우리 저장소(S3) 파일 주소를 순서대로 한 번씩 모은다. */
export function collectFileUrls(rows: ExportRow[]): string[] {
  const found = new Set<string>();
  for (const row of rows) {
    for (const [column, value] of Object.entries(row)) {
      if (OMIT_COLUMNS.has(column) || value === null || value === undefined) continue;
      const text = typeof value === 'string' ? value : value instanceof Date ? '' : JSON.stringify(value);
      for (const match of text.matchAll(S3_URL_PATTERN)) found.add(match[0]);
    }
  }
  return [...found];
}

/** S3 주소 → 객체 키. 우리 저장소 주소가 아니면 null. */
export function s3KeyOfUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.host !== S3_HOST) return null;
    const key = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    return key || null;
  } catch {
    return null;
  }
}

/** ZIP 안 첨부 파일 경로. 이름이 겹치면 '이름 (2).확장자' 처럼 번호를 붙인다. */
export function fileZipPath(folder: string, url: string, used: Set<string>): string {
  const key = s3KeyOfUrl(url) ?? url;
  const base = (key.split('/').pop() || 'file').replace(/[\\/:*?"<>|]/g, '_');
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot) : '';
  let candidate = `첨부파일/${folder}/${base}`;
  for (let n = 2; used.has(candidate); n++) candidate = `첨부파일/${folder}/${stem} (${n})${ext}`;
  used.add(candidate);
  return candidate;
}

/* ── 내려받기 티켓 ─────────────────────────────────────────────
 * 브라우저가 링크로 바로 받도록(큰 파일도 메모리에 담지 않게) 5분짜리 서명된 티켓을 주소에 붙인다.
 * 로그인 토큰과 다른 키로 서명해 티켓을 로그인 토큰으로 쓸 수 없다. */

const TICKET_TTL_MS = 5 * 60_000;

function ticketSignature(payload: string, secret: string): string {
  return createHmac('sha256', `${secret}:church-export`).update(payload).digest('base64url');
}

export function signExportTicket(input: { churchId: number; userId: number }, secret: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ c: input.churchId, u: input.userId, e: now + TICKET_TTL_MS })).toString('base64url');
  return `${payload}.${ticketSignature(payload, secret)}`;
}

export function verifyExportTicket(ticket: string, secret: string, now = Date.now()): { churchId: number; userId: number } | null {
  const [payload, signature, extra] = String(ticket ?? '').split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(ticketSignature(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { c, u, e } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!Number.isInteger(c) || !Number.isInteger(u) || typeof e !== 'number' || e < now) return null;
    return { churchId: c, userId: u };
  } catch {
    return null;
  }
}
