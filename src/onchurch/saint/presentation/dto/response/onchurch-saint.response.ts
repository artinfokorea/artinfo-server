import { ApiProperty } from '@nestjs/swagger';
import { OnchurchSaint, OnchurchSaintGender } from '@/onchurch/saint/domain/entity/onchurch-saint.entity';
import { OnchurchSaintPrayer } from '@/onchurch/saint/domain/entity/onchurch-saint-prayer.entity';
import { OnchurchSaintTag } from '@/onchurch/saint/domain/entity/onchurch-saint-tag.entity';
import { OnchurchSaintWithTags } from '@/onchurch/saint/application/usecase/onchurch-saint.usecase';
import { OnchurchSaintRelationView } from '@/onchurch/saint/application/usecase/onchurch-saint-relation.usecase';

export class OnchurchSaintTagResponse {
  @ApiProperty({ type: Number }) id: number;
  @ApiProperty({ type: String }) name: string;

  constructor(t: OnchurchSaintTag) {
    this.id = t.id;
    this.name = t.name;
  }
}

export class OnchurchSaintTagListResponse {
  @ApiProperty({ type: [OnchurchSaintTagResponse] })
  tags: OnchurchSaintTagResponse[];
  constructor(items: OnchurchSaintTag[]) {
    this.tags = items.map(t => new OnchurchSaintTagResponse(t));
  }
}

export class OnchurchSaintResponse {
  @ApiProperty({ type: Number }) id: number;
  @ApiProperty({ type: String }) name: string;
  @ApiProperty({ type: String, nullable: true }) photoUrl: string | null;
  @ApiProperty({ type: String, nullable: true }) birthDate: string | null;
  @ApiProperty({ enum: ['male', 'female'], nullable: true }) gender: OnchurchSaintGender | null;
  @ApiProperty({ type: String, nullable: true }) phone: string | null;
  @ApiProperty({ type: String, nullable: true }) email: string | null;
  @ApiProperty({ type: String, nullable: true }) address: string | null;
  @ApiProperty({ type: String, nullable: true }) position: string | null;
  @ApiProperty({ type: String, nullable: true }) ordinationDate: string | null;
  @ApiProperty({ type: String, nullable: true }) faithLevel: string | null;
  @ApiProperty({ type: String, nullable: true }) memo: string | null;
  @ApiProperty({ type: Boolean }) isFavorite: boolean;
  @ApiProperty({ type: [OnchurchSaintTagResponse] }) tags: OnchurchSaintTagResponse[];

  constructor(s: OnchurchSaint, tags: OnchurchSaintTag[] = []) {
    this.id = s.id;
    this.name = s.name;
    this.photoUrl = s.photoUrl;
    this.birthDate = s.birthDate;
    this.gender = s.gender;
    this.phone = s.phone;
    this.email = s.email;
    this.address = s.address;
    this.position = s.position;
    this.ordinationDate = s.ordinationDate;
    this.faithLevel = s.faithLevel;
    this.memo = s.memo;
    this.isFavorite = s.isFavorite ?? false;
    this.tags = tags.map(t => new OnchurchSaintTagResponse(t));
  }
}

export class OnchurchSaintListResponse {
  @ApiProperty({ type: [OnchurchSaintResponse] })
  saints: OnchurchSaintResponse[];
  constructor(items: OnchurchSaintWithTags[]) {
    this.saints = items.map(v => new OnchurchSaintResponse(v.saint, v.tags));
  }
}

export class OnchurchSaintRelationResponse {
  @ApiProperty({ type: Number }) id: number;
  @ApiProperty({ type: String }) relation: string;
  @ApiProperty({ type: Number }) relatedSaintId: number;
  @ApiProperty({ type: String }) relatedSaintName: string;
  @ApiProperty({ type: String, nullable: true }) relatedSaintPhotoUrl: string | null;

  constructor(v: OnchurchSaintRelationView) {
    this.id = v.id;
    this.relation = v.relation;
    this.relatedSaintId = v.relatedSaintId;
    this.relatedSaintName = v.relatedSaintName;
    this.relatedSaintPhotoUrl = v.relatedSaintPhotoUrl;
  }
}

export class OnchurchSaintRelationListResponse {
  @ApiProperty({ type: [OnchurchSaintRelationResponse] })
  relations: OnchurchSaintRelationResponse[];
  constructor(items: OnchurchSaintRelationView[]) {
    this.relations = items.map(v => new OnchurchSaintRelationResponse(v));
  }
}

export class OnchurchSaintPrayerResponse {
  @ApiProperty({ type: Number }) id: number;
  @ApiProperty({ type: String }) content: string;
  @ApiProperty({ type: String }) createdAt: string;

  constructor(p: OnchurchSaintPrayer) {
    this.id = p.id;
    this.content = p.content;
    this.createdAt = p.createdAt instanceof Date ? p.createdAt.toISOString() : String(p.createdAt);
  }
}

export class OnchurchSaintPrayerListResponse {
  @ApiProperty({ type: [OnchurchSaintPrayerResponse] })
  prayers: OnchurchSaintPrayerResponse[];
  constructor(items: OnchurchSaintPrayer[]) {
    this.prayers = items.map(p => new OnchurchSaintPrayerResponse(p));
  }
}

export class OnchurchSaintBulkCreateResponse {
  @ApiProperty({ type: Number, description: '등록한 성도 수' })
  createdCount: number;
  constructor(createdCount: number) {
    this.createdCount = createdCount;
  }
}
