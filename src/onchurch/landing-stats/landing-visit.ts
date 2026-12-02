/** 랜딩 방문 기록의 순수 규칙 — 공개 API 로 들어온 값을 거르고, 방문 경로·접속 환경에 이름을 붙인다 */

/**
 * 이벤트 '종류'만 정해 둔다. 섹션·버튼·입력칸 이름(key·label)은 웹이 화면에서 읽어 보내므로
 * 랜딩이나 가입 화면이 바뀌어도 서버를 고칠 필요가 없다.
 */
export const LANDING_EVENT_NAMES = [
  'section_view',
  'click_signup',
  'click_contact',
  'click_site',
  'click_other',
  'signup_visit',
  'signup_step',
  'signup_field',
  'signup_error',
  'signup_complete',
] as const;
export type LandingEventName = (typeof LANDING_EVENT_NAMES)[number];

/**
 * 같은 랜딩으로 보기로 한 버전 — [합칠 버전, 남길 버전]. 기동 시 쌓인 기록을 옮기고, 이후 들어오는 기록도 남길 버전으로 저장한다.
 * ff4590 → o0m72c: 교회 사례 아래에 가입 버튼 하나만 추가했다 (2026-12-01)
 */
export const MERGED_LANDING_VERSIONS: ReadonlyMap<string, string> = new Map([['ff4590', 'o0m72c']]);

/**
 * 가입 화면 버전을 보내기 전에 쌓인 방문 — 기동 시 가입 기록의 시각·단계로 버전을 채운다.
 * tinpse: 3단계(기본 정보·연락처·인증), av6hxb: 첫 단계를 교회 이름 한 칸으로 줄인 4단계 (2026-12-02 17:51 KST 커밋, 배포 여유 10분)
 */
export const SIGNUP_VERSION_BACKFILL = {
  before: { version: 'tinpse', label: '교회 기본 정보 → 교회 연락처 → 본인 인증 및 약관 동의', until: '2026-12-02T08:51:38Z' },
  after: { version: 'av6hxb', label: '교회 이름 → 담임목사님과 홈페이지 주소 → 교회 연락처 → 본인 인증 및 약관 동의', from: '2026-12-02T09:01:38Z' },
  /** 이 시각 뒤의 기록은 웹이 버전을 보내므로 건드리지 않는다 */
  end: '2026-12-03T15:00:00Z',
} as const;

export const MAX_EVENTS_PER_REQUEST = 30;
export const MAX_EVENTS_PER_VISIT = 150;
export const MAX_REQUESTS_PER_IP_HOUR = 3000;
export const RETENTION_DAYS = 180;

const MAX_SECONDS = 3600;
const MAX_SECTIONS = 40;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface LandingSource {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  clickId: string | null;
  referrer: string | null;
}

export interface LandingSection {
  key: string;
  label: string;
}

export interface LandingEvent {
  name: LandingEventName;
  key: string;
  label: string;
  section: string | null;
  pos: number;
  seconds: number;
}

export interface LandingTrack {
  visitId: string;
  seconds: number;
  loadMs: number | null;
  visitCount: number;
  source: LandingSource;
  landing: { version: string; headline: string; sections: LandingSection[] } | null;
  /** 가입 화면 버전 — 가입 단계 구성이 바뀌면 웹이 새 값을 보낸다 */
  signupForm: { version: string; label: string } | null;
  events: LandingEvent[];
}

type Raw = Record<string, unknown>;

function obj(raw: unknown): Raw {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Raw) : {};
}

function text(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  // Postgres 텍스트에 넣을 수 없는 NUL 문자도 함께 없앤다
  const value = raw.replace(/\0/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
  return value || null;
}

function int(raw: unknown, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return min;
  return Math.min(Math.max(Math.round(raw), min), max);
}

/** 형식이 틀리면 null (클라이언트 오류로 만들지 않고 조용히 버린다) */
export function normalizeTrack(raw: unknown): LandingTrack | null {
  const body = obj(raw);
  if (typeof body.visitId !== 'string' || !UUID_V4.test(body.visitId)) return null;

  const source = obj(body.source);
  const landing = obj(body.landing);
  const sentVersion = typeof landing.version === 'string' && /^[a-z0-9]{1,16}$/.test(landing.version) ? landing.version : null;
  const version = sentVersion && (MERGED_LANDING_VERSIONS.get(sentVersion) ?? sentVersion);
  const signupForm = obj(body.signupForm);
  const signupVersion = typeof signupForm.version === 'string' && /^[a-z0-9]{1,16}$/.test(signupForm.version) ? signupForm.version : null;

  const sections = (Array.isArray(landing.sections) ? landing.sections.slice(0, MAX_SECTIONS) : []).flatMap(item => {
    const key = text(obj(item).key, 120);
    return key ? [{ key, label: text(obj(item).label, 120) ?? key }] : [];
  });

  const events = (Array.isArray(body.events) ? body.events.slice(0, MAX_EVENTS_PER_REQUEST) : []).flatMap(item => {
    const event = obj(item);
    const name = LANDING_EVENT_NAMES.find(n => n === event.name);
    const key = text(event.key, 120);
    if (!name || !key) return [];
    return [
      {
        name,
        key,
        label: text(event.label, 120) ?? key,
        section: text(event.section, 120),
        pos: int(event.pos, 0, 1000),
        seconds: int(event.seconds, 0, MAX_SECONDS),
      },
    ];
  });

  return {
    visitId: body.visitId.toLowerCase(),
    seconds: int(body.seconds, 0, MAX_SECONDS),
    loadMs: typeof body.loadMs === 'number' && body.loadMs > 0 && body.loadMs <= 60000 ? Math.round(body.loadMs) : null,
    visitCount: int(body.visitCount, 1, 100),
    source: {
      utmSource: text(source.utmSource, 60),
      utmMedium: text(source.utmMedium, 60),
      utmCampaign: text(source.utmCampaign, 100),
      utmContent: text(source.utmContent, 100),
      clickId: text(source.clickId, 20),
      referrer: text(source.referrer, 500),
    },
    landing: version ? { version, headline: text(landing.headline, 120) ?? version, sections } : null,
    signupForm: signupVersion ? { version: signupVersion, label: text(signupForm.label, 200) ?? signupVersion } : null,
    events,
  };
}

const DIRECT = '직접 방문·알 수 없음';
const META = '인스타·페이스북';
const PAID_MEDIUM = /^(cpc|ppc|cpm|ads?|display|banner|paid.*)$/i;

const SOURCE_NAMES: [RegExp, string][] = [
  [/^(google|adwords|youtube)/, '구글'],
  [/^naver/, '네이버'],
  [/^(ig|fb|instagram|facebook|meta|threads)([._-].*)?$/, META],
  [/^kakao/, '카카오'],
  [/^daum/, '다음'],
];

const REFERRER_NAMES: [RegExp, string][] = [
  [/(^|\.)google\.(com|co\.kr)$/, '구글'],
  [/(^|\.)youtube\.com$/, '구글'],
  [/(^|\.)naver\.com$/, '네이버'],
  [/(^|\.)(instagram|facebook|threads)\.(com|net)$/, META],
  [/(^|\.)kakao\.com$/, '카카오'],
  [/(^|\.)daum\.net$/, '다음'],
];

const CLICK_ID_NAMES: Record<string, string> = { google: '구글 광고', naver: '네이버 광고' };

export function classifyChannel(source: Partial<LandingSource>): string {
  if (source.clickId && CLICK_ID_NAMES[source.clickId]) return CLICK_ID_NAMES[source.clickId];
  if (source.utmSource) {
    const raw = source.utmSource.toLowerCase();
    const name = SOURCE_NAMES.find(([pattern]) => pattern.test(raw))?.[1] ?? raw;
    return PAID_MEDIUM.test(source.utmMedium ?? '') ? `${name} 광고` : name;
  }
  // fbclid 는 광고가 아닌 게시물 링크에도 붙는다 — utm 이 없으면 광고인지 알 수 없다
  if (source.clickId === 'meta') return META;
  return channelFromReferrer(source.referrer);
}

function channelFromReferrer(referrer: string | null | undefined): string {
  if (!referrer) return DIRECT;
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return DIRECT;
  }
  if (!host || /^(www\.)?(everychurch\.co\.kr|onchurch\.kr)$/.test(host)) return DIRECT;
  if (/\.(everychurch\.co\.kr|onchurch\.kr)$/.test(host)) return '온교회 교회 홈페이지';
  return REFERRER_NAMES.find(([pattern]) => pattern.test(host))?.[1] ?? host.slice(0, 100);
}

/** 앱 안에서 열린 화면은 자동완성·키보드 동작이 달라 따로 본다 */
export function describeEnvironment(userAgent: string): string {
  if (/Instagram/i.test(userAgent)) return '인스타그램 앱';
  if (/FBAN|FBAV/i.test(userAgent)) return '페이스북 앱';
  if (/KAKAOTALK/i.test(userAgent)) return '카카오톡 앱';
  if (/NAVER\(inapp/i.test(userAgent)) return '네이버 앱';
  if (/iPad|Tablet/i.test(userAgent)) return '태블릿';
  if (/Mobi|iPhone|Android/i.test(userAgent)) return '모바일 브라우저';
  return 'PC';
}

function parseDay(raw: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const time = Date.parse(`${raw}T00:00:00Z`);
  // 2026-02-30 처럼 없는 날짜는 다른 날로 넘어가므로 되돌려 비교한다
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== raw ? null : time;
}

export function isValidDateRange(from: string, to: string): boolean {
  const start = parseDay(from);
  const end = parseDay(to);
  if (start === null || end === null || start > end) return false;
  return (end - start) / 86_400_000 < RETENTION_DAYS;
}
