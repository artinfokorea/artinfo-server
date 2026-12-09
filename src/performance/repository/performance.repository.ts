import { Injectable } from '@nestjs/common';
import { Brackets, DataSource, Repository } from 'typeorm';
import { Performance } from '@/performance/performance.entity';
import { PerformanceFetcher } from '@/performance/repository/operation/performance.fetcher';
import { PerformanceCounter } from '@/performance/repository/operation/performance.counter';
import { PerformanceCreator } from '@/performance/repository/operation/performance.creator';
import { PerformanceNotFound } from '@/performance/performance.exception';
import { PerformanceEditor } from '@/performance/repository/operation/performance.editor';
import { VISITOR_NOT_ADMIN_SQL } from '@/admin/domain/artinfo-admin-policy';

@Injectable()
export class PerformanceRepository extends Repository<Performance> {
  constructor(dataSource: DataSource) {
    super(Performance, dataSource.createEntityManager());
  }

  async editOrThrow(editor: PerformanceEditor): Promise<void> {
    const performance = await this.findOneBy({ id: editor.performanceId, user: { id: editor.userId } });
    if (!performance) throw new PerformanceNotFound();

    await this.update(
      { id: editor.performanceId, user: { id: editor.userId } },
      {
        title: editor.title,
        introduction: editor.introduction,
        time: editor.time,
        age: editor.age,
        cast: editor.cast,
        ticketPrice: editor.ticketPrice,
        host: editor.host,
        reservationUrl: editor.reservationUrl,
        posterImageUrl: editor.posterImageUrl,
        startAt: editor.startAt,
        endAt: editor.endAt,
        area: editor.area,
        customAreaName: editor.customAreaName,
      },
    );
  }

  async findOneOrThrowById(id: number): Promise<Performance> {
    const performance = await this.findOne({ relations: ['area', 'user'], where: { id } });
    if (!performance) throw new PerformanceNotFound();

    return performance;
  }

  async deleteOrThrow(userId: number, performanceId: number): Promise<void> {
    const result = await this.delete({ id: performanceId, user: { id: userId } });
    if (result.affected === 0) throw new PerformanceNotFound();
  }

  async find(fetcher: PerformanceFetcher): Promise<Performance[]> {
    const queryBuilder = this.createQueryBuilder('performance').leftJoinAndSelect('performance.area', 'area').leftJoinAndSelect('area.province', 'province');

    const currentKST = new Date();
    currentKST.setHours(currentKST.getHours() + 9);
    currentKST.setUTCHours(0, 0, 0, 0);

    queryBuilder.andWhere('performance.endAt >= :currentKST', { currentKST });
    if (fetcher.keyword) {
      queryBuilder.andWhere(
        new Brackets(qb => {
          qb.where('LOWER(performance.title) LIKE LOWER(:keyword)', { keyword: `%${fetcher.keyword}%` })
            .orWhere('LOWER(performance.customAreaName) LIKE LOWER(:keyword)', { keyword: `%${fetcher.keyword}%` })
            .orWhere('LOWER(performance.cast) LIKE LOWER(:keyword)', { keyword: `%${fetcher.keyword}%` })
            .orWhere('LOWER(performance.host) LIKE LOWER(:keyword)', { keyword: `%${fetcher.keyword}%` })
            .orWhere('LOWER(area.name) LIKE LOWER(:keyword)', { keyword: `%${fetcher.keyword}%` });
        }),
      );
    }

    if (fetcher.provinceIds.length) {
      queryBuilder.andWhere('province.id IN (:...provinceIds)', { provinceIds: fetcher.provinceIds });
    }

    if (fetcher.categories.length) {
      queryBuilder.andWhere('performance.category IN (:...categories)', { categories: fetcher.categories });
    }

    return await queryBuilder.orderBy('performance.isAd', 'DESC').addOrderBy('performance.endAt', 'ASC').skip(fetcher.skip).take(fetcher.take).getMany();
  }

  /**
   * 연관 공연 후보 — 신호(출연자·공연장·시리즈·주최·장르·지역)마다 아직 끝나지 않은 같은 분류 공연을 조금씩 모은다.
   * 점수는 도메인(pickRelated)이 매긴다. 신호별로 따로 받아야 서울처럼 공연이 많은 지역이 다른 신호를 밀어내지 않는다.
   */
  /**
   * 진행 중(종료일 ≥ today, 'YYYY-MM-DD' KST 날짜) 공연 id 를 최근 days 일 상세 조회수 순으로. 조회수 = 상세를 본 (방문자 × 날짜) 수, 관리자 브라우저 제외.
   * 조회수가 같으면(기록 없음 포함) 종료일 이른 순 → id 순.
   */
  async findPopularOngoingIds(size: number, days: number, today: string): Promise<number[]> {
    const rows: { id: number }[] = await this.query(
      `WITH views AS (
         SELECT substring(t.p FROM '^/performances/([0-9]+)$')::int AS id, count(DISTINCT (a.day, a.visitor_id)) AS views
           FROM artinfo_visitor_daily_activity a
          CROSS JOIN LATERAL jsonb_array_elements_text(a.paths) AS t(p)
          WHERE a.day > (now() AT TIME ZONE 'Asia/Seoul')::date - $2::int
            AND t.p ~ '^/performances/[0-9]+$'
            AND ${VISITOR_NOT_ADMIN_SQL}
          GROUP BY 1
       )
       SELECT p.id
         FROM performances p
         LEFT JOIN views v ON v.id = p.id
        WHERE p.end_at >= $3::date
        ORDER BY COALESCE(v.views, 0) DESC, p.end_at ASC, p.id ASC
        LIMIT $1`,
      [size, days, today],
    );
    return rows.map(row => Number(row.id));
  }

  async findRelatedCandidates(source: Performance, signals: { castNames: string[]; keywords: string[] }): Promise<Performance[]> {
    const currentKST = new Date();
    currentKST.setHours(currentKST.getHours() + 9);
    currentKST.setUTCHours(0, 0, 0, 0);

    const base = (take: number) =>
      this.createQueryBuilder('performance')
        .leftJoinAndSelect('performance.area', 'area')
        .leftJoinAndSelect('area.province', 'province')
        .where('performance.endAt >= :currentKST', { currentKST })
        .andWhere('performance.id <> :id', { id: source.id })
        .andWhere('performance.category = :category', { category: source.category })
        .orderBy('performance.startAt', 'ASC')
        .take(take);

    const queries: Promise<Performance[]>[] = [];
    for (const name of signals.castNames.slice(0, 5)) {
      queries.push(
        base(10)
          .andWhere('performance.cast LIKE :name', { name: `%${name}%` })
          .getMany(),
      );
    }
    if (source.area?.id) queries.push(base(15).andWhere('area.id = :areaId', { areaId: source.area.id }).getMany());
    if (source.host?.trim()) queries.push(base(10).andWhere('performance.host = :host', { host: source.host }).getMany());
    for (const keyword of signals.keywords.slice(0, 3)) {
      queries.push(
        base(10)
          .andWhere('performance.title LIKE :keyword', { keyword: `%${keyword}%` })
          .getMany(),
      );
    }
    if (source.area?.province?.id) {
      queries.push(base(20).andWhere('province.id = :provinceId', { provinceId: source.area.province.id }).getMany());
    }
    return (await Promise.all(queries)).flat();
  }

  async countPerformances(counter: PerformanceCounter): Promise<number> {
    const queryBuilder = this.createQueryBuilder('performance')
      .leftJoinAndSelect('performance.area', 'area') //
      .leftJoinAndSelect('area.province', 'province');

    if (counter.isPreArranged) {
      const currentKST = new Date();
      currentKST.setHours(currentKST.getHours() + 9);
      queryBuilder.andWhere('performance.endAt > :currentKST', { currentKST });
    }

    if (counter.keyword) {
      queryBuilder.andWhere(
        new Brackets(qb => {
          qb.where('LOWER(performance.title) LIKE LOWER(:keyword)', { keyword: `%${counter.keyword}%` })
            .orWhere('LOWER(performance.customAreaName) LIKE LOWER(:keyword)', { keyword: `%${counter.keyword}%` })
            .orWhere('LOWER(performance.cast) LIKE LOWER(:keyword)', { keyword: `%${counter.keyword}%` })
            .orWhere('LOWER(performance.host) LIKE LOWER(:keyword)', { keyword: `%${counter.keyword}%` })
            .orWhere('LOWER(area.name) LIKE LOWER(:keyword)', { keyword: `%${counter.keyword}%` });
        }),
      );
    }

    if (counter.provinceIds.length) {
      queryBuilder.andWhere('province.id IN (:...provinceIds)', { provinceIds: counter.provinceIds });
    }

    if (counter.categories.length) {
      queryBuilder.andWhere('performance.category IN (:...categories)', { categories: counter.categories });
    }

    return await queryBuilder.getCount();
  }

  async createPerformance(creator: PerformanceCreator): Promise<number> {
    const performance = await this.save({
      kopisId: creator.kopisId,
      title: creator.title,
      introduction: creator.introduction,
      category: creator.category,
      time: creator.time,
      age: creator.age,
      cast: creator.cast,
      ticketPrice: creator.ticketPrice,
      host: creator.host,
      reservationUrl: creator.reservationUrl,
      posterImageUrl: creator.posterImageUrl,
      startAt: creator.startAt,
      endAt: creator.endAt,
      area: creator.area,
      customAreaName: creator.customAreaName,
      user: creator.user,
    });

    return performance.id;
  }
}
