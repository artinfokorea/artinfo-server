import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ArrayType, NotBlank } from '@/common/decorator/validator';
import { OnchurchUpsertMyChurchCommand } from '@/onchurch/church/application/command/onchurch-upsert-my-church.command';

export class OnchurchHomeCustomLinkRequest {
  @IsString()
  @MaxLength(40)
  @ApiProperty({ type: String, required: true, description: '커스텀 바로가기 제목', example: '새가족 등록' })
  title: string;

  @IsString()
  @MaxLength(120)
  @ApiProperty({ type: String, required: true, description: '커스텀 바로가기 설명', example: '처음 오신 분은 여기서 등록해주세요' })
  desc: string;

  @IsString()
  @MaxLength(2000)
  @ApiProperty({ type: String, required: true, description: '이동 주소 (URL)', example: 'https://forms.gle/xxxx' })
  url: string;
}

export class OnchurchUpsertMyChurchRequest {
  @NotBlank()
  @ApiProperty({ type: String, required: true, description: '서브도메인 (영문 소문자/숫자/하이픈)', example: 'onchurch' })
  slug: string;

  @NotBlank()
  @ApiProperty({ type: String, required: true, description: '교회 이름 (한글)', example: '온교회' })
  name: string;

  @ApiProperty({ type: String, required: false, description: '영문명', example: 'ONCHURCH', nullable: true })
  eng: string | null;

  @ApiProperty({ type: String, required: false, description: '태그라인', nullable: true })
  tagline: string | null;

  @ApiProperty({ type: String, required: false, description: '전화번호 (사이트 운영 시 필수)', nullable: true })
  phone: string | null;

  @ApiProperty({ type: String, required: false, description: '이메일 (사이트 운영 시 필수)', nullable: true })
  email: string | null;

  @ApiProperty({ type: String, required: false, description: '주소 (사이트 운영 시 필수)', nullable: true })
  address: string | null;

  @ApiProperty({ type: String, required: false, description: '대표자', nullable: true })
  representative: string | null;

  @ApiProperty({ type: String, required: false, description: '사업자등록번호', nullable: true })
  businessNo: string | null;

  @ApiProperty({ type: String, required: false, description: '로고 이미지 URL', nullable: true })
  logoUrl: string | null;

  @ApiProperty({
    type: String,
    required: false,
    description: '로고+교회 이름이 한 장에 담긴 가로형 이미지 URL. 보내지 않으면 기존 값 유지, null 이면 제거',
    nullable: true,
  })
  brandImageUrl?: string | null;

  @ApiProperty({ type: String, required: false, description: '유튜브 채널 URL', nullable: true })
  youtubeUrl: string | null;

  @ApiProperty({ type: String, required: false, description: '인스타그램 URL', nullable: true })
  instagramUrl: string | null;

  @ApiProperty({ type: String, required: false, description: '라이브 영상 URL (watch?v=...)', nullable: true })
  liveUrl: string | null;

  @ApiProperty({ type: Boolean, required: false, description: '실시간 방송(라이브) 켜짐 여부', default: false })
  isLive?: boolean;

  @ArrayType()
  @ApiProperty({ type: [String], required: true, description: '활성화된 페이지 ID 배열', example: ['about', 'worship', 'notices'] })
  enabledPages: string[];

  @ArrayType()
  @ApiProperty({
    type: [String],
    required: false,
    description: '홈페이지 섹션 노출 순서',
    example: ['banner', 'hero', 'worship', 'sermons', 'visit', 'pastor'],
  })
  homeSectionOrder?: string[];

  @IsOptional()
  @ArrayType()
  @ApiProperty({
    type: [String],
    required: false,
    description: "홈 '바로가기' 노출 항목(순서 포함). 비면 기본",
    example: ['worship', 'sermons', 'gallery', 'instagram'],
  })
  homeQuickLinks?: string[];

  @IsOptional()
  @ValidateNested()
  @Type(() => OnchurchHomeCustomLinkRequest)
  @ApiProperty({
    type: OnchurchHomeCustomLinkRequest,
    required: false,
    nullable: true,
    description: "홈 '바로가기' 커스텀 항목(제목·설명·이동 주소). 없으면 null",
  })
  homeCustomLink?: OnchurchHomeCustomLinkRequest | null;

  @IsOptional()
  @ApiProperty({ type: String, required: false, description: "공개 사이트 고정 UI 문구 언어 ('ko' | 'en'). 기본 'ko'", example: 'ko' })
  siteLang?: string;

  toCommand(): OnchurchUpsertMyChurchCommand {
    return new OnchurchUpsertMyChurchCommand({
      slug: this.slug,
      name: this.name,
      eng: this.eng ?? null,
      tagline: this.tagline ?? null,
      phone: this.phone ?? null,
      email: this.email ?? null,
      address: this.address ?? null,
      representative: this.representative ?? null,
      businessNo: this.businessNo ?? null,
      logoUrl: this.logoUrl ?? null,
      brandImageUrl: this.brandImageUrl === undefined ? undefined : this.brandImageUrl?.trim() || null,
      youtubeUrl: this.youtubeUrl ?? null,
      instagramUrl: this.instagramUrl ?? null,
      liveUrl: this.liveUrl ?? null,
      isLive: this.isLive ?? false,
      enabledPages: this.enabledPages ?? [],
      homeSectionOrder: this.homeSectionOrder ?? [],
      homeQuickLinks: this.homeQuickLinks ?? [],
      homeCustomLink: this.homeCustomLink
        ? { title: this.homeCustomLink.title.trim(), desc: this.homeCustomLink.desc.trim(), url: this.homeCustomLink.url.trim() }
        : null,
      siteLang: this.siteLang === 'en' ? 'en' : 'ko',
    });
  }
}
