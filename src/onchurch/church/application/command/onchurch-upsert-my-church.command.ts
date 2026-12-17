import type { OnchurchHomeCustomLink } from '@/onchurch/church/domain/entity/onchurch-church.entity';

export class OnchurchUpsertMyChurchCommand {
  slug: string;
  name: string;
  eng: string | null;
  tagline: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  representative: string | null;
  businessNo: string | null;
  logoUrl: string | null;
  // undefined 면 기존 값을 유지한다(이 필드를 보내지 않는 저장 요청이 값을 지우지 않게).
  brandImageUrl: string | null | undefined;
  youtubeUrl: string | null;
  instagramUrl: string | null;
  liveUrl: string | null;
  isLive: boolean;
  enabledPages: string[];
  homeSectionOrder: string[];
  homeQuickLinks: string[];
  homeCustomLink: OnchurchHomeCustomLink | null;
  siteLang: string;

  constructor(params: {
    slug: string;
    name: string;
    eng: string | null;
    tagline: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    representative: string | null;
    businessNo: string | null;
    logoUrl: string | null;
    brandImageUrl?: string | null;
    youtubeUrl: string | null;
    instagramUrl: string | null;
    liveUrl: string | null;
    isLive: boolean;
    enabledPages: string[];
    homeSectionOrder: string[];
    homeQuickLinks: string[];
    homeCustomLink: OnchurchHomeCustomLink | null;
    siteLang: string;
  }) {
    this.slug = params.slug;
    this.name = params.name;
    this.eng = params.eng;
    this.tagline = params.tagline;
    this.phone = params.phone;
    this.email = params.email;
    this.address = params.address;
    this.representative = params.representative;
    this.businessNo = params.businessNo;
    this.logoUrl = params.logoUrl;
    this.brandImageUrl = params.brandImageUrl;
    this.youtubeUrl = params.youtubeUrl;
    this.instagramUrl = params.instagramUrl;
    this.liveUrl = params.liveUrl;
    this.isLive = params.isLive;
    this.enabledPages = params.enabledPages;
    this.homeSectionOrder = params.homeSectionOrder;
    this.homeQuickLinks = params.homeQuickLinks;
    this.homeCustomLink = params.homeCustomLink;
    this.siteLang = params.siteLang;
  }
}
