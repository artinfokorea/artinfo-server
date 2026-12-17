import { BaseEntity, Column, CreateDateColumn, DeleteDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { OnchurchSiteDesign } from '@/onchurch/church/application/service/onchurch-site-design';

export type OnchurchHomeCustomLink = { title: string; desc: string; url: string };

@Entity('onchurch_churches')
export class OnchurchChurch extends BaseEntity {
  @PrimaryGeneratedColumn('increment', { name: 'id' })
  id: number;

  @Column({ type: 'int', name: 'owner_id', unique: true })
  ownerId: number;

  @Column({ type: 'varchar', name: 'slug', unique: true })
  slug: string;

  @Column({ type: 'varchar', name: 'name' })
  name: string;

  @Column({ type: 'varchar', name: 'eng', nullable: true })
  eng: string | null;

  @Column({ type: 'varchar', name: 'tagline', nullable: true })
  tagline: string | null;

  @Column({ type: 'varchar', name: 'phone', nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', name: 'email', nullable: true })
  email: string | null;

  @Column({ type: 'varchar', name: 'address', nullable: true })
  address: string | null;

  @Column({ type: 'varchar', name: 'representative', nullable: true })
  representative: string | null;

  @Column({ type: 'varchar', name: 'business_no', nullable: true })
  businessNo: string | null;

  @Column({ type: 'varchar', name: 'logo_url', nullable: true })
  logoUrl: string | null;

  // 로고와 교회 이름이 한 장에 담긴 가로형 이미지. 있으면 공개 사이트 상단 메뉴에서 로고+이름 텍스트 대신 이 이미지만 보인다.
  @Column({ type: 'varchar', name: 'brand_image_url', nullable: true })
  brandImageUrl: string | null;

  @Column({ type: 'varchar', name: 'youtube_url', nullable: true })
  youtubeUrl: string | null;

  @Column({ type: 'varchar', name: 'instagram_url', nullable: true })
  instagramUrl: string | null;

  @Column({ type: 'varchar', name: 'naver_verification', nullable: true })
  naverVerification: string | null;

  // 구글 서치콘솔 HTML 태그 인증 코드(content 값). 교회 페이지 <head> 에 google-site-verification 메타로 나간다.
  @Column({ type: 'varchar', name: 'google_verification', nullable: true })
  googleVerification: string | null;

  // 마스터 전용 메모(운영 메모). 교회 관리자·공개 응답에는 내려가지 않는다.
  @Column({ type: 'text', name: 'master_memo', nullable: true })
  masterMemo: string | null;

  // 교회가 직접 보유한 도메인(대표 호스트). 예: 'www.eunseok.kr' 또는 'eunseok.kr'.
  // 값이 있으면 그 주소로 이 교회 홈페이지가 서빙되고, {slug}.everychurch.co.kr 은 이 주소로 308 리다이렉트된다.
  // 마스터만 설정하며, DB 등록만으로는 동작하지 않는다 — Vercel 프로젝트 Domains 등록 + 교회 DNS 변경이 함께 끝나야 한다.
  @Column({ type: 'varchar', name: 'custom_domain', nullable: true })
  customDomain: string | null;

  // 관리자가 등록하는 라이브 영상 URL(watch?v=...). 켤 때 이 영상으로 임베드한다.
  @Column({ type: 'varchar', name: 'live_url', nullable: true })
  liveUrl: string | null;

  // 관리자가 켠 '실시간 방송' 상태. 켠 시각으로부터 일정 시간 경과 시 표시 단계에서 자동 종료 처리.
  @Column({ type: 'boolean', name: 'is_live', default: false })
  isLive: boolean;

  @Column({ type: 'timestamp', name: 'live_started_at', nullable: true })
  liveStartedAt: Date | null;

  @Column({ type: 'jsonb', name: 'enabled_pages', default: () => "'[]'::jsonb" })
  enabledPages: string[];

  @Column({ type: 'jsonb', name: 'home_section_order', default: () => "'[]'::jsonb" })
  homeSectionOrder: string[];

  // 홈 '바로가기'에 노출할 항목 키 배열(순서 포함). 비어 있으면 기본 항목을 노출한다.
  @Column({ type: 'jsonb', name: 'home_quick_links', default: () => "'[]'::jsonb" })
  homeQuickLinks: string[];

  // 홈 '바로가기' 커스텀 항목(제목·설명·이동 주소). homeQuickLinks 에 'custom' 키가 포함될 때 노출한다. 미설정이면 null.
  @Column({ type: 'jsonb', name: 'home_custom_link', nullable: true })
  homeCustomLink: OnchurchHomeCustomLink | null;

  // 홈 배너 노출 타입. 'image' | 'video'. 두 타입 배너를 모두 보관하고 공개 사이트에는 선택된 타입만 노출한다.
  @Column({ type: 'varchar', name: 'banner_type', default: () => "'image'" })
  bannerType: string;

  // 공개 사이트 고정 UI 문구 언어. 'ko' | 'en'. 교회 입력 콘텐츠는 이 값과 무관하게 원문 유지.
  @Column({ type: 'varchar', name: 'site_lang', default: () => "'ko'" })
  siteLang: string;

  // 공개 홈페이지 렌더링 템플릿. 'default'(기본 모던) | 'classic'(충현교회 스타일 전통형).
  // 값 지정은 운영자가 DB에서 직접 변경한다(관리자 UI/일반 저장 경로에서는 건드리지 않음).
  @Column({ type: 'varchar', name: 'site_template', default: () => "'default'" })
  siteTemplate: string;

  // 공개 홈페이지 디자인 설정(섹션별 기본/모던 + 메인·포인트 색). null 이면 미설정 — 프론트가 site_template 기준으로 폴백.
  // 형식·정규화는 application/service/onchurch-site-design.ts 참고.
  @Column({ type: 'jsonb', name: 'site_design', nullable: true })
  siteDesign: OnchurchSiteDesign | null;

  // 추천인 이벤트용 교회 고유 코드. 관리자 결제 화면에서 처음 조회하는 시점에 생성·저장한다(기존 교회 포함).
  @Column({ type: 'varchar', name: 'referral_code', unique: true, nullable: true })
  referralCode: string | null;

  // 이 교회가 입력한 추천인(추천한 교회)의 id. 한 번 정해지면 변경하지 않는다.
  @Column({ type: 'int', name: 'referred_by_church_id', nullable: true })
  referredByChurchId: number | null;

  @Column({ type: 'int', name: 'sort_order', nullable: true })
  sortOrder: number | null;

  @Column({ type: 'boolean', name: 'is_published', default: false })
  isPublished: boolean;

  @Column({ type: 'timestamp', name: 'first_published_at', nullable: true })
  firstPublishedAt: Date | null;

  @CreateDateColumn({ type: 'timestamp', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamp', name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}
