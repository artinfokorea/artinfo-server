/**
 * 공연 상세 하단 "연관 공연" 점수 규칙.
 * 같은 출연자 > 같은 공연장 > 같은 시리즈 > 같은 주최 > 비슷한 장르(제목 키워드) > 같은 지역.
 */
export type RelatedReason = 'CAST' | 'VENUE' | 'SERIES' | 'HOST' | 'GENRE' | 'REGION';

export interface RelatedCandidate {
  id: number;
  title: string;
  cast: string;
  host: string;
  areaId: number | null;
  provinceId: number | null;
  startAt: Date;
}

export interface RelatedPick<T extends RelatedCandidate = RelatedCandidate> {
  candidate: T;
  score: number;
  reason: RelatedReason;
}

const WEIGHT: Record<RelatedReason, number> = { CAST: 5, VENUE: 4, SERIES: 3, HOST: 2, GENRE: 2, REGION: 1 };
/** 이유를 하나만 보여줄 때의 우선순위 */
const REASON_ORDER: RelatedReason[] = ['CAST', 'VENUE', 'SERIES', 'HOST', 'GENRE', 'REGION'];

const MEANINGLESS = new Set(['미정', '출연진', '출연진 미정', '추후 공개', '추후공개', '없음', '기타']);

/** 출연진 문자열 → 이름 목록. 괄호(악기), 끝의 "외"·"등" 을 떼고 2~20자만 */
export function castNames(cast: string | null | undefined): string[] {
  if (!cast) return [];
  const names = cast
    .split(/[,，、·/|\n]/)
    .map(name =>
      name
        .replace(/\([^)]*\)/g, '')
        .replace(/\s*(외|등)(\s*\d+\s*명)?\s*$/, '')
        .trim(),
    )
    .filter(name => name.length >= 2 && name.length <= 20 && !MEANINGLESS.has(name));
  return [...new Set(names)];
}

/** 제목에서 찾을 장르 키워드 — 악기·성부·편성·형식·작곡가·시즌 */
export const GENRE_KEYWORDS = [
  '피아노',
  '바이올린',
  '비올라',
  '첼로',
  '콘트라베이스',
  '플루트',
  '클라리넷',
  '오보에',
  '바순',
  '호른',
  '트럼펫',
  '트롬본',
  '튜바',
  '색소폰',
  '하프',
  '기타',
  '오르간',
  '타악',
  '마림바',
  '소프라노',
  '메조',
  '테너',
  '바리톤',
  '성악',
  '가곡',
  '합창',
  '오페라',
  '오케스트라',
  '교향악',
  '교향곡',
  '필하모닉',
  '심포니',
  '실내악',
  '콰르텟',
  '사중주',
  '트리오',
  '삼중주',
  '앙상블',
  '브라스',
  '윈드',
  '리사이틀',
  '독주회',
  '협주곡',
  '갈라',
  '바흐',
  '모차르트',
  '베토벤',
  '슈베르트',
  '쇼팽',
  '슈만',
  '리스트',
  '브람스',
  '차이콥스키',
  '드보르작',
  '말러',
  '드뷔시',
  '라벨',
  '라흐마니노프',
  '비발디',
  '헨델',
  '신년',
  '송년',
  '크리스마스',
  '캐롤',
];

export function genreKeywords(title: string): string[] {
  return GENRE_KEYWORDS.filter(keyword => title.includes(keyword));
}

/** "클래식 온: 포핸즈 오딧세이 [대구]" → "클래식온". 콜론·대괄호 앞이 4글자 이상일 때만 시리즈로 본다 */
export function seriesKey(title: string): string | null {
  const match = title.match(/^([^:\[\]]+?)\s*[:\[]/);
  if (!match) return null;
  const key = match[1].replace(/\s+/g, '');
  return key.length >= 4 ? key : null;
}

/** 같은 공연의 다른 회차(제목만 같은 다른 id)를 거르려고 쓰는 제목 — 대괄호·공백 제거 */
const normalizedTitle = (title: string) => title.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, '');
const normalizedHost = (host: string) => host.replace(/\s+/g, '').replace(/\(주\)|㈜/g, '');

export function scoreRelated(source: RelatedCandidate, candidate: RelatedCandidate): { score: number; reasons: RelatedReason[] } {
  const reasons: RelatedReason[] = [];
  let score = 0;

  const sourceCast = new Set(castNames(source.cast));
  const sharedCast = castNames(candidate.cast).filter(name => sourceCast.has(name)).length;
  if (sharedCast) {
    score += WEIGHT.CAST * Math.min(sharedCast, 2);
    reasons.push('CAST');
  }
  if (source.areaId !== null && source.areaId === candidate.areaId) {
    score += WEIGHT.VENUE;
    reasons.push('VENUE');
  }
  const series = seriesKey(source.title);
  if (series && series === seriesKey(candidate.title)) {
    score += WEIGHT.SERIES;
    reasons.push('SERIES');
  }
  const host = normalizedHost(source.host ?? '');
  if (host.length >= 2 && !MEANINGLESS.has(host) && host === normalizedHost(candidate.host ?? '')) {
    score += WEIGHT.HOST;
    reasons.push('HOST');
  }
  const sourceGenres = new Set(genreKeywords(source.title));
  const sharedGenres = genreKeywords(candidate.title).filter(keyword => sourceGenres.has(keyword)).length;
  if (sharedGenres) {
    score += WEIGHT.GENRE * Math.min(sharedGenres, 2);
    reasons.push('GENRE');
  }
  if (source.provinceId !== null && source.provinceId === candidate.provinceId) {
    score += WEIGHT.REGION;
    reasons.push('REGION');
  }
  return { score, reasons };
}

/** 점수 높은 순(같으면 원본 시작일과 가까운 순)으로 limit 개. 0점·자기 자신·같은 제목은 뺀다 */
export function pickRelated<T extends RelatedCandidate>(source: RelatedCandidate, candidates: T[], limit: number): RelatedPick<T>[] {
  const sourceTitle = normalizedTitle(source.title);
  const seen = new Set<number>([source.id]);
  const picks: (RelatedPick<T> & { distance: number })[] = [];
  for (const candidate of candidates) {
    if (seen.has(candidate.id) || normalizedTitle(candidate.title) === sourceTitle) continue;
    seen.add(candidate.id);
    const { score, reasons } = scoreRelated(source, candidate);
    if (score <= 0) continue;
    const reason = REASON_ORDER.find(r => reasons.includes(r)) as RelatedReason;
    picks.push({ candidate, score, reason, distance: Math.abs(candidate.startAt.getTime() - source.startAt.getTime()) });
  }
  // 도시만 다른 투어 공연이 자리를 다 차지하지 않게, 정렬한 뒤 같은 제목은 가장 앞(점수 높은) 하나만 남긴다
  const titles = new Set<string>();
  return picks
    .sort((a, b) => b.score - a.score || a.distance - b.distance)
    .filter(pick => {
      const title = normalizedTitle(pick.candidate.title);
      if (titles.has(title)) return false;
      titles.add(title);
      return true;
    })
    .slice(0, limit)
    .map(({ candidate, score, reason }) => ({ candidate, score, reason }));
}
