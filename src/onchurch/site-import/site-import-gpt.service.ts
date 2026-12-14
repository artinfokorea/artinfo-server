import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';

// 주보 PPT 와 같은 모델. 따로 바꾸고 싶으면 SITE_IMPORT_MODEL.
const MODEL = process.env['SITE_IMPORT_MODEL'] || process.env['WORSHIP_ORDER_MODEL'] || 'gpt-6.2-sol';

export const PLAN_PROMPT = `당신은 한국 교회 홈페이지의 메뉴 구조를 분석합니다.
홈 화면 글과 링크 목록("번호. 링크 글자 | 주소")을 받습니다. 아래 JSON 하나로만 답하세요.
{
  "infoLinks": [번호, ...],
  "boards": [{ "link": 번호, "type": "sermon" | "notice" | "gallery", "name": "게시판 이름" }],
  "banners": [사진 번호, ...]
}
- infoLinks: 교회 소개, 담임목사 인사말, 비전, 연혁, 섬기는 사람들(교역자), 예배 안내(예배 시간), 오시는 길(교통·주차), 연락처가 있을 만한 페이지. 최대 8개, 중요한 것부터.
- banners: '홈 사진 목록'에서 홈 첫 화면의 큰 대표 사진(메인 배너·슬라이드)만. 최대 5개. 로고·아이콘·작은 썸네일·게시판 글 사진은 빼세요. 없으면 빈 배열.
- boards: 글 목록 게시판.
  sermon = 설교·말씀·주일설교·설교 영상, notice = 교회소식·공지사항·주보·광고, gallery = 사진·앨범·갤러리.
  type 마다 최대 2개, 가장 대표적인 것부터. 자유게시판·기도요청·회원 게시판은 넣지 마세요.
- name 은 링크 글자를 짧게(예: "주일설교", "교회소식", "교회앨범").
- 반드시 목록에 있는 번호만 쓰세요. 없으면 빈 배열.`;

export const INFO_PROMPT = `당신은 한국 교회 홈페이지 글에서 교회 기본 정보를 찾습니다. 아래 JSON 하나로만 답하세요.
{
  "name": "교회 이름" | null,
  "address": "도로명 주소 등 전체 주소" | null,
  "phone": "대표 전화" | null,
  "email": "대표 이메일" | null,
  "pastorName": "담임목사 성함(직함 빼고)" | null,
  "pastorGreeting": "담임목사 인사말 본문" | null,
  "worships": [{ "name": "주일 1부 예배", "time": "주일 오전 9:00", "place": "본당" | null, "daily": false }],
  "tagline": "교회 표어나 한 줄 소개" | null,
  "visions": [{ "title": "비전 제목(짧게)", "description": "설명" | null }],
  "histories": [{ "year": "2012", "title": "교회 설립", "description": "자세한 내용" | null }],
  "transportations": [{ "tag": "지하철" | "버스" | "자가용" | "주차" | "기타", "title": "4호선 산본역 3번 출구", "description": "도보 5분" | null }],
  "staffs": [{ "name": "이름(직함 빼고)", "role": "부목사" | null }]
}
- 글에 적힌 것만 쓰세요. 추측하거나 지어내지 마세요. 없으면 null 또는 빈 배열.
- pastorGreeting 은 원문 문장 그대로, 문단은 빈 줄로 나누고 3000자 안으로.
- worships: 예배 하나마다 한 줄. time 은 요일과 시각을 함께(예: "주일 오전 11:00", "수요일 오후 7:30").
  매일 드리는 예배(새벽기도회 등)는 daily: true.
- 주소에 우편번호는 빼세요. 전화·이메일은 맨 아래 꼬리말에 있는 경우가 많아요.
- visions: 비전·표어·핵심 가치 항목마다 한 줄. 최대 8개.
- histories: 연혁 항목마다 한 줄, 원문 순서대로. year 는 연도(필요하면 '2012.03'). 최대 80개.
- transportations: 오시는 길의 교통편·주차 안내 하나마다 한 줄. 최대 10개.
- staffs: 담임목사를 뺀 교역자·직원. 최대 40명.`;

export const LIST_PROMPT = `당신은 한국 교회 홈페이지 게시판의 글 목록 화면을 읽습니다.
화면 글과 링크 목록("번호. 링크 글자 | 주소")을 받습니다. 아래 JSON 하나로만 답하세요.
{
  "posts": [{ "link": 번호, "title": "글 제목", "date": "YYYY-MM-DD" | null }],
  "nextPageLink": 번호 | null
}
- posts: 이 게시판에 올라온 글로 가는 링크만, 화면 순서대로. 메뉴·카테고리·페이지 번호·글쓰기 링크는 빼세요.
- title 은 링크 글자나 화면에 보이는 제목 그대로. date 는 목록에 날짜가 보일 때만.
- nextPageLink: 다음 쪽(2, 다음, ›) 링크 번호. 없으면 null.
- 반드시 목록에 있는 번호만 쓰세요.`;

/** 홈페이지 가져오기에서 AI 에 묻는 일(메뉴 분석·기본 정보·글 목록). 실패하면 null. */
@Injectable()
export class SiteImportGptService {
  private readonly logger = new Logger(SiteImportGptService.name);
  // 화면이 기다리지 않는 뒤 작업이라 넉넉히 기다린다.
  private readonly openai = new OpenAI({ apiKey: process.env['OPENAI_API_KEY'], maxRetries: 1, timeout: 120_000 });

  async json(system: string, user: string): Promise<Record<string, unknown> | null> {
    try {
      const response = await this.openai.chat.completions.create({
        model: MODEL,
        reasoning_effort: 'low',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_completion_tokens: 8000,
      });
      const content = response.choices[0]?.message?.content;
      const parsed: unknown = content ? JSON.parse(content) : null;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch (e) {
      this.logger.warn(`홈페이지 가져오기 AI 호출 실패: ${(e as Error).message}`);
      return null;
    }
  }
}
