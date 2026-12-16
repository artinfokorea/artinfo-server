import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import {
  IOnchurchChurchOverviewRepository,
  OnchurchChurchOverviewRow,
} from '@/onchurch/master/domain/repository/onchurch-church-overview.repository.interface';
import { OnchurchChurch } from '@/onchurch/church/domain/entity/onchurch-church.entity';
import { OnchurchUser } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { OnchurchAuth } from '@/onchurch/auth/domain/entity/onchurch-auth.entity';
import { OnchurchPastor } from '@/onchurch/about/domain/entity/onchurch-pastor.entity';
import { PagingItems } from '@/common/type/type';

@Injectable()
export class OnchurchChurchOverviewRepository implements IOnchurchChurchOverviewRepository {
  constructor(
    @InjectRepository(OnchurchChurch)
    private readonly churchRepository: Repository<OnchurchChurch>,
  ) {}

  async findPage(params: { keyword: string | null; publishedOnly: boolean; page: number; size: number }): Promise<PagingItems<OnchurchChurchOverviewRow>> {
    const keyword = params.keyword?.trim();

    // church.owner_id = user.id 직접 조인 (정식 relation이 아니므로 임의 조인 사용)
    // 담임목사(onchurch_pastors)는 church_id가 unique라 1:1 조인. 소프트 삭제 행은 제외한다.
    const base = (): SelectQueryBuilder<OnchurchChurch> => {
      const qb = this.churchRepository
        .createQueryBuilder('church')
        .leftJoin(OnchurchUser, 'owner', 'owner.id = church.owner_id')
        .leftJoin(OnchurchPastor, 'pastor', 'pastor.church_id = church.id AND pastor.deleted_at IS NULL');
      if (params.publishedOnly) {
        qb.andWhere('church.is_published = :published', { published: true });
      }
      if (keyword) {
        qb.andWhere('(church.name ILIKE :kw OR pastor.name ILIKE :kw OR owner.name ILIKE :kw OR owner.phone ILIKE :kw OR church.master_memo ILIKE :kw)', {
          kw: `%${keyword}%`,
        });
      }
      return qb;
    };

    const totalCount = await base().getCount();

    const rows = await base()
      // 소유자(owner)의 마지막 세션 갱신 시각 = 마지막 접속(활동) 근사치.
      // 로그인 시 onchurch_auths 행이 INSERT되고, 토큰 갱신 시 updated_at이 UPDATE된다. 마스터가 대신 들어간 세션은 뺀다.
      .leftJoin(
        sub =>
          sub
            .select('auth.user_id', 'user_id')
            .addSelect('MAX(auth.updated_at)', 'last_activity')
            .from(OnchurchAuth, 'auth')
            .where('auth.impersonated_by IS NULL')
            .groupBy('auth.user_id'),
        'sess',
        'sess.user_id = church.owner_id',
      )
      // 추천인 이벤트: 추천한 교회 이름(self join) + 이 교회를 추천인으로 입력한 교회 수.
      .leftJoin(OnchurchChurch, 'referrer', 'referrer.id = church.referred_by_church_id')
      .leftJoin(
        sub =>
          sub
            .select('c2.referred_by_church_id', 'church_id')
            .addSelect('COUNT(*)', 'referred_count')
            .from(OnchurchChurch, 'c2')
            .where('c2.referred_by_church_id IS NOT NULL')
            .groupBy('c2.referred_by_church_id'),
        'ref',
        'ref.church_id = church.id',
      )
      .select('church.id', 'id')
      .addSelect('church.name', 'name')
      .addSelect('church.slug', 'slug')
      .addSelect('church.address', 'address')
      .addSelect('church.is_published', 'isPublished')
      .addSelect('church.first_published_at', 'firstPublishedAt')
      .addSelect('owner.name', 'ownerName')
      .addSelect('owner.phone', 'ownerPhone')
      .addSelect('pastor.name', 'pastorName')
      .addSelect('owner.free_trial_until', 'freeTrialUntil')
      .addSelect('owner.paid_until', 'paidUntil')
      .addSelect('owner.is_test', 'isTest')
      .addSelect('church.naver_verification', 'naverVerification')
      .addSelect('church.google_verification', 'googleVerification')
      .addSelect('church.master_memo', 'masterMemo')
      .addSelect('church.custom_domain', 'customDomain')
      .addSelect('church.site_template', 'siteTemplate')
      .addSelect('church.referral_code', 'referralCode')
      .addSelect('referrer.name', 'referredByChurchName')
      .addSelect('ref.referred_count', 'referredCount')
      .addSelect('sess.last_activity', 'lastActivity')
      .orderBy('church.id', 'DESC')
      .offset((params.page - 1) * params.size)
      .limit(params.size)
      .getRawMany();

    const items: OnchurchChurchOverviewRow[] = rows.map(r => ({
      id: Number(r.id),
      name: r.name,
      slug: r.slug,
      address: r.address ?? null,
      isPublished: !!r.isPublished,
      firstPublishedAt: r.firstPublishedAt ? new Date(r.firstPublishedAt) : null,
      ownerName: r.ownerName ?? null,
      ownerPhone: r.ownerPhone ?? null,
      pastorName: r.pastorName ?? null,
      freeTrialUntil: r.freeTrialUntil ? new Date(r.freeTrialUntil) : null,
      paidUntil: r.paidUntil ? new Date(r.paidUntil) : null,
      naverVerification: r.naverVerification ?? null,
      googleVerification: r.googleVerification ?? null,
      masterMemo: r.masterMemo ?? null,
      customDomain: r.customDomain?.trim() || null,
      siteTemplate: r.siteTemplate?.trim() || 'default',
      referralCode: r.referralCode ?? null,
      referredByChurchName: r.referredByChurchName ?? null,
      referredCount: Number(r.referredCount ?? 0),
      isTest: !!r.isTest,
      lastActivity: r.lastActivity ? new Date(r.lastActivity) : null,
    }));

    return { items, totalCount };
  }

  async findOwnerIdByChurchId(churchId: number): Promise<number | null> {
    const church = await this.churchRepository.findOne({ where: { id: churchId }, select: { id: true, ownerId: true } });
    return church?.ownerId ?? null;
  }

  async findNameById(churchId: number): Promise<string | null> {
    const church = await this.churchRepository.findOne({ where: { id: churchId }, select: { id: true, name: true } });
    return church?.name ?? null;
  }

  async updateNaverVerification(churchId: number, naverVerification: string | null): Promise<boolean> {
    const result = await this.churchRepository.update({ id: churchId }, { naverVerification });
    return (result.affected ?? 0) > 0;
  }

  async updateGoogleVerification(churchId: number, googleVerification: string | null): Promise<boolean> {
    const result = await this.churchRepository.update({ id: churchId }, { googleVerification });
    return (result.affected ?? 0) > 0;
  }

  async updateMasterMemo(churchId: number, masterMemo: string | null): Promise<boolean> {
    const result = await this.churchRepository.update({ id: churchId }, { masterMemo });
    return (result.affected ?? 0) > 0;
  }

  async updateSiteTemplate(churchId: number, siteTemplate: string): Promise<boolean> {
    const result = await this.churchRepository.update({ id: churchId }, { siteTemplate });
    return (result.affected ?? 0) > 0;
  }

  async updateCustomDomain(churchId: number, customDomain: string | null): Promise<boolean> {
    const result = await this.churchRepository.update({ id: churchId }, { customDomain });
    return (result.affected ?? 0) > 0;
  }

  async findChurchIdByCustomDomain(customDomain: string): Promise<number | null> {
    const church = await this.churchRepository.findOne({ where: { customDomain }, select: { id: true } });
    return church?.id ?? null;
  }

  // 마스터가 운영 ON 으로 바꾸면 첫 오픈 시각(first_published_at)도 비어 있을 때만 함께 채운다.
  // is_published=true 인데 first_published_at 이 null 이면 관리자 콘솔이 '시작하기'에 갇히므로 두 값은 항상 같이 움직여야 한다.
  async updatePublished(churchId: number, isPublished: boolean): Promise<boolean> {
    const result = await this.churchRepository
      .createQueryBuilder()
      .update()
      .set(isPublished ? { isPublished: true, firstPublishedAt: () => 'COALESCE(first_published_at, NOW())' } : { isPublished: false })
      .where('id = :churchId', { churchId })
      .execute();
    return (result.affected ?? 0) > 0;
  }
}
