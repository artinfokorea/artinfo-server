import { ApiProperty } from '@nestjs/swagger';
import { Performance } from '@/performance/performance.entity';
import { PerformanceResponse } from '@/performance/dto/response/performance.response';
import { RelatedPick, RelatedReason } from '@/performance/domain/related-performance';

export class RelatedPerformanceResponse extends PerformanceResponse {
  @ApiProperty({
    type: 'string',
    enum: ['CAST', 'VENUE', 'SERIES', 'HOST', 'GENRE', 'REGION'],
    description: '추천 이유 (가장 강한 하나) — 같은 출연자 · 같은 공연장 · 같은 시리즈 · 같은 주최 · 비슷한 장르 · 같은 지역',
    example: 'CAST',
  })
  reason: RelatedReason;

  constructor(pick: RelatedPick<Performance & { areaId: number | null; provinceId: number | null }>) {
    super(pick.candidate);
    this.reason = pick.reason;
  }
}

export class RelatedPerformancesResponse {
  @ApiProperty({ type: [RelatedPerformanceResponse], required: true, description: '연관 공연 (점수 높은 순)' })
  performances: RelatedPerformanceResponse[];

  constructor(picks: RelatedPick<Performance & { areaId: number | null; provinceId: number | null }>[]) {
    this.performances = picks.map(pick => new RelatedPerformanceResponse(pick));
  }
}
