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
  youtubeUrl: string | null;
  instagramUrl: string | null;
  liveUrl: string | null;
  isLive: boolean;
  enabledPages: string[];
  homeSectionOrder: string[];
  // undefined 면 기존 값 유지(이 값을 모르는 저장 호출이 순서를 지우지 않도록)
  aboutTabOrder?: string[];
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
    youtubeUrl: string | null;
    instagramUrl: string | null;
    liveUrl: string | null;
    isLive: boolean;
    enabledPages: string[];
    homeSectionOrder: string[];
    aboutTabOrder?: string[];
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
    this.youtubeUrl = params.youtubeUrl;
    this.instagramUrl = params.instagramUrl;
    this.liveUrl = params.liveUrl;
    this.isLive = params.isLive;
    this.enabledPages = params.enabledPages;
    this.homeSectionOrder = params.homeSectionOrder;
    this.aboutTabOrder = params.aboutTabOrder;
    this.homeQuickLinks = params.homeQuickLinks;
    this.homeCustomLink = params.homeCustomLink;
    this.siteLang = params.siteLang;
  }
}
