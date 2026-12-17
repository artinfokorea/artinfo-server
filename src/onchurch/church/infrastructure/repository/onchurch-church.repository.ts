import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  IOnchurchChurchRepository,
  OnchurchChurchSearchRow,
  OnchurchChurchUpsertParams,
} from '@/onchurch/church/domain/repository/onchurch-church.repository.interface';
import { OnchurchChurch } from '@/onchurch/church/domain/entity/onchurch-church.entity';
import type { OnchurchSiteDesign } from '@/onchurch/church/application/service/onchurch-site-design';
import { OnchurchUser } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { OnchurchPastor } from '@/onchurch/about/domain/entity/onchurch-pastor.entity';
import { OnchurchChurchNotFound } from '@/onchurch/church/domain/exception/onchurch-church.exception';

@Injectable()
export class OnchurchChurchRepository implements IOnchurchChurchRepository {
  constructor(
    @InjectRepository(OnchurchChurch)
    private readonly churchRepository: Repository<OnchurchChurch>,
  ) {}

  async findByOwnerId(ownerId: number): Promise<OnchurchChurch | null> {
    return this.churchRepository.findOneBy({ ownerId });
  }

  async findById(id: number): Promise<OnchurchChurch | null> {
    return this.churchRepository.findOneBy({ id });
  }

  async findBySlug(slug: string): Promise<OnchurchChurch | null> {
    return this.churchRepository.findOneBy({ slug });
  }

  async findPublishedBySlug(slug: string): Promise<OnchurchChurch | null> {
    return this.churchRepository.findOneBy({ slug, isPublished: true });
  }

  async findAllPublished(): Promise<OnchurchChurch[]> {
    return this.churchRepository.find({
      where: { isPublished: true },
      order: { sortOrder: { direction: 'ASC', nulls: 'LAST' }, createdAt: 'DESC', id: 'DESC' },
    });
  }

  async searchPublishedByName(keyword: string, limit: number): Promise<OnchurchChurchSearchRow[]> {
    // 검색어의 %, _ 가 와일드카드로 먹지 않도록 이스케이프한다.
    const escaped = keyword.replace(/[\\%_]/g, ch => `\\${ch}`);
    const { entities, raw } = await this.churchRepository
      .createQueryBuilder('church')
      .leftJoin(OnchurchPastor, 'pastor', 'pastor.church_id = church.id AND pastor.deleted_at IS NULL')
      .addSelect('pastor.name', 'pastor_name')
      .where('church.is_published = :pub', { pub: true })
      .andWhere('church.name ILIKE :kw', { kw: `%${escaped}%` })
      .orderBy('church.name', 'ASC')
      .addOrderBy('church.id', 'ASC')
      .limit(limit)
      .getRawAndEntities();
    return entities.map((church, i) => ({ church, pastorName: raw[i]?.pastor_name ?? null }));
  }

  async findAllWithCustomDomain(): Promise<OnchurchChurch[]> {
    return this.churchRepository
      .createQueryBuilder('church')
      .where('church.custom_domain IS NOT NULL')
      .andWhere("church.custom_domain <> ''")
      .orderBy('church.id', 'ASC')
      .getMany();
  }

  async findPublishedWithExpiredSubscription(now: Date): Promise<OnchurchChurch[]> {
    // 무료체험 대상자(결제 이력이 아예 없는 사용자)만 자동 OFF 대상.
    //  - free_trial 만료(null 이거나 now 이하)
    //  - paid_until IS NULL(결제한 적 없음) — 결제 만료는 조건에서 제외하여 결제 이력이 있으면 자동으로 닫지 않는다.
    return this.churchRepository
      .createQueryBuilder('church')
      .innerJoin(OnchurchUser, 'u', 'u.id = church.owner_id AND u.deleted_at IS NULL')
      .where('church.is_published = :pub', { pub: true })
      .andWhere('(u.free_trial_until IS NULL OR u.free_trial_until <= :now)', { now })
      .andWhere('u.paid_until IS NULL')
      .getMany();
  }

  async bulkUnpublishByOwnerIds(ownerIds: number[]): Promise<number> {
    if (ownerIds.length === 0) return 0;
    const result = await this.churchRepository.update({ ownerId: In(ownerIds), isPublished: true }, { isPublished: false });
    return result.affected ?? 0;
  }

  async upsertByOwnerId(ownerId: number, params: OnchurchChurchUpsertParams): Promise<OnchurchChurch> {
    const existing = await this.churchRepository.findOneBy({ ownerId });

    if (existing) {
      // 라이브가 꺼짐→켜짐으로 바뀔 때만 시작 시각을 갱신한다(다른 항목 저장 시 리셋 방지).
      const liveStartedAt = params.isLive && !existing.isLive ? new Date() : params.isLive ? existing.liveStartedAt : null;
      Object.assign(existing, {
        slug: params.slug,
        name: params.name,
        eng: params.eng,
        tagline: params.tagline,
        phone: params.phone,
        email: params.email,
        address: params.address,
        representative: params.representative,
        businessNo: params.businessNo,
        logoUrl: params.logoUrl,
        brandImageUrl: params.brandImageUrl === undefined ? existing.brandImageUrl : params.brandImageUrl,
        youtubeUrl: params.youtubeUrl,
        instagramUrl: params.instagramUrl,
        liveUrl: params.liveUrl,
        isLive: params.isLive,
        liveStartedAt,
        enabledPages: params.enabledPages,
        homeSectionOrder: params.homeSectionOrder,
        homeQuickLinks: params.homeQuickLinks,
        homeCustomLink: params.homeCustomLink,
        siteLang: params.siteLang,
      });
      return this.churchRepository.save(existing);
    }

    const created = this.churchRepository.create({
      ownerId,
      ...params,
      brandImageUrl: params.brandImageUrl ?? null,
      liveStartedAt: params.isLive ? new Date() : null,
    });
    return this.churchRepository.save(created);
  }

  async updateSiteTemplate(ownerId: number, siteTemplate: string): Promise<OnchurchChurch> {
    const church = await this.churchRepository.findOneBy({ ownerId });
    if (!church) throw new OnchurchChurchNotFound();
    church.siteTemplate = siteTemplate;
    return this.churchRepository.save(church);
  }

  async updateSiteDesign(ownerId: number, siteDesign: OnchurchSiteDesign | null): Promise<OnchurchChurch> {
    const church = await this.churchRepository.findOneBy({ ownerId });
    if (!church) throw new OnchurchChurchNotFound();
    church.siteDesign = siteDesign;
    return this.churchRepository.save(church);
  }

  async findByReferralCode(referralCode: string): Promise<OnchurchChurch | null> {
    return this.churchRepository.findOneBy({ referralCode });
  }

  async updateReferralCode(churchId: number, referralCode: string): Promise<OnchurchChurch> {
    const church = await this.churchRepository.findOneBy({ id: churchId });
    if (!church) throw new OnchurchChurchNotFound();
    church.referralCode = referralCode;
    return this.churchRepository.save(church);
  }

  async updateReferredByChurchId(churchId: number, referredByChurchId: number): Promise<OnchurchChurch> {
    const church = await this.churchRepository.findOneBy({ id: churchId });
    if (!church) throw new OnchurchChurchNotFound();
    church.referredByChurchId = referredByChurchId;
    return this.churchRepository.save(church);
  }

  async countReferredByChurchId(churchId: number): Promise<number> {
    return this.churchRepository.countBy({ referredByChurchId: churchId });
  }

  async updatePublished(ownerId: number, isPublished: boolean, firstPublishedAt?: Date): Promise<OnchurchChurch> {
    const church = await this.churchRepository.findOneBy({ ownerId });
    if (!church) throw new OnchurchChurchNotFound();
    church.isPublished = isPublished;
    if (firstPublishedAt && !church.firstPublishedAt) {
      church.firstPublishedAt = firstPublishedAt;
    }
    return this.churchRepository.save(church);
  }

  async updateOwnerId(churchId: number, ownerId: number): Promise<void> {
    await this.churchRepository.update({ id: churchId }, { ownerId });
  }

  async updateBannerType(churchId: number, bannerType: string): Promise<void> {
    await this.churchRepository.update({ id: churchId }, { bannerType });
  }

  async turnOffLive(churchId: number): Promise<void> {
    await this.churchRepository.update({ id: churchId }, { isLive: false, liveStartedAt: null });
  }
}
