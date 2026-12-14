/** 기존 홈페이지에서 뽑은 내용. 작업(onchurch_site_import_jobs.result)에 그대로 저장하고 화면에 보여 준다. */

export type SiteBoardType = 'sermon' | 'notice' | 'gallery';

export type ExtractedWorship = { name: string; time: string; place: string | null; daily: boolean };

export type ExtractedInfo = {
  name: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  pastorName: string | null;
  pastorGreeting: string | null;
  worships: ExtractedWorship[];
};

export type ExtractedPost = {
  /** 결과 안에서만 쓰는 번호(s1, n3, g2 …). 적용할 때 고른 것을 가리킨다. */
  id: string;
  type: SiteBoardType;
  /** 원래 게시판 이름. 설교 시리즈·소식 분류·사진 분류 이름이 된다. */
  board: string;
  title: string;
  /** YYYY-MM-DD, 모르면 null */
  date: string | null;
  url: string;
  /** 글 내용(메뉴·꼬리말을 걷어 낸 것) */
  text: string | null;
  videoUrl: string | null;
  images: string[];
};

export type ExtractedBoard = { type: SiteBoardType; name: string; url: string; count: number };

export type SiteExtraction = {
  sourceUrl: string;
  info: ExtractedInfo;
  boards: ExtractedBoard[];
  posts: ExtractedPost[];
  warnings: string[];
};

export const INFO_FIELDS = ['address', 'phone', 'email', 'pastor', 'worships'] as const;
export type InfoField = (typeof INFO_FIELDS)[number];

export type SiteApplyRequest = { info: InfoField[]; postIds: string[] };

export type SiteApplyResult = {
  info: InfoField[];
  sermons: number;
  notices: number;
  galleries: number;
  skipped: number;
  failed: number;
  errors: string[];
};
