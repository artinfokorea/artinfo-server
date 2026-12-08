import { castNames, genreKeywords, pickRelated, RelatedCandidate, seriesKey } from '@/performance/domain/related-performance';

const base = (over: Partial<RelatedCandidate>): RelatedCandidate => ({
  id: 0,
  title: '',
  cast: '',
  host: '',
  areaId: null,
  provinceId: null,
  startAt: new Date('2026-12-20T00:00:00Z'),
  ...over,
});

describe('castNames', () => {
  it('쉼표·가운뎃점으로 나누고, 괄호 속 악기와 "외"·"등" 을 떼어낸다', () => {
    expect(castNames('장남부, 권주희 (피아노), 정지교 외')).toEqual(['장남부', '권주희', '정지교']);
    expect(castNames('손열음·클라라 주미 강 등')).toEqual(['손열음', '클라라 주미 강']);
  });

  it('한 글자, 미정 같은 의미 없는 값은 버리고 중복은 한 번만', () => {
    expect(castNames('미정, 김, 출연진 미정, 홍길동, 홍길동')).toEqual(['홍길동']);
  });
});

describe('genreKeywords · seriesKey', () => {
  it('제목에서 악기·편성·작곡가 키워드를 찾는다', () => {
    expect(genreKeywords('조성진 피아노 리사이틀 — 쇼팽 & 드뷔시')).toEqual(['피아노', '리사이틀', '쇼팽', '드뷔시']);
    expect(genreKeywords('뮤지컬 갈라 콘서트')).toEqual(['갈라']);
  });

  it('콜론·대괄호 앞을 시리즈 이름으로 본다 (4글자 미만이면 없음)', () => {
    expect(seriesKey('클래식 온: 포핸즈 오딧세이 [대구]')).toBe('클래식온');
    expect(seriesKey('[대구] 송년 음악회')).toBeNull();
    expect(seriesKey('송년 음악회')).toBeNull();
  });
});

describe('pickRelated', () => {
  const source = base({
    id: 1,
    title: '클래식 온: 포핸즈 오딧세이 [대구]',
    cast: '장남부, 권주희',
    host: '대구광역시청',
    areaId: 10,
    provinceId: 3,
    startAt: new Date('2026-12-08T00:00:00Z'),
  });

  it('출연자 > 공연장 > 시리즈 > 주최 > 장르 > 지역 순으로 점수를 매기고, 가장 강한 이유를 붙인다', () => {
    const result = pickRelated(
      source,
      [
        base({ id: 2, title: '대구 송년음악회', provinceId: 3 }), // 지역 1
        base({ id: 3, title: '권주희 피아노 독주회', cast: '권주희' }), // 출연자 5 + 장르(피아노? 원본엔 없음) 0
        base({ id: 4, title: '겨울 실내악', areaId: 10, provinceId: 3 }), // 공연장 4 + 지역 1
        base({ id: 5, title: '클래식 온: 현악 사중주 [부산]' }), // 시리즈 3
        base({ id: 6, title: '시민 음악회', host: '대구광역시청' }), // 주최 2
        base({ id: 7, title: '아무 관련 없는 공연' }), // 0 — 제외
      ],
      10,
    );
    expect(result.map(r => [r.candidate.id, r.reason])).toEqual([
      [3, 'CAST'],
      [4, 'VENUE'],
      [5, 'SERIES'],
      [6, 'HOST'],
      [2, 'REGION'],
    ]);
  });

  it('같은 점수면 시작일이 원본과 가까운 공연을 먼저, 자기 자신·같은 제목(회차 중복)은 뺀다', () => {
    const result = pickRelated(
      source,
      [
        base({ id: 1, title: 'x', areaId: 10 }),
        base({ id: 8, title: '클래식 온: 포핸즈 오딧세이 [대구]', areaId: 10 }),
        base({ id: 9, title: '먼 공연', areaId: 10, startAt: new Date('2027-03-01T00:00:00Z') }),
        base({ id: 10, title: '가까운 공연', areaId: 10, startAt: new Date('2026-12-10T00:00:00Z') }),
      ],
      4,
    );
    expect(result.map(r => r.candidate.id)).toEqual([10, 9]);
  });

  it('후보끼리 제목이 같으면(도시만 다른 투어 공연) 점수가 가장 높은 하나만 남긴다', () => {
    const film = base({ id: 1, title: '지브리 & 디즈니 영화음악 오케스트라 콘서트 [익산]', cast: '김유원', provinceId: 5 });
    const result = pickRelated(
      film,
      [
        base({ id: 2, title: '크리스마스 영화음악 & 캐롤 FESTA [부산]', cast: '김유원' }),
        base({ id: 3, title: '크리스마스 영화음악 & 캐롤 FESTA [대구]', cast: '김유원', provinceId: 5 }),
        base({ id: 4, title: '크리스마스 영화음악 &  캐롤 FESTA [부천]', cast: '김유원' }),
        base({ id: 5, title: '지브리 & 디즈니 영화음악 FESTA [부산]', cast: '김유원' }),
      ],
      4,
    );
    expect(result.map(r => r.candidate.id)).toEqual([3, 5]);
  });

  it('장르 키워드가 겹치면 비슷한 공연, 개수만큼 자른다', () => {
    const piano = base({ id: 1, title: '봄의 피아노 리사이틀' });
    const result = pickRelated(
      piano,
      [base({ id: 2, title: '첼로 리사이틀' }), base({ id: 3, title: '피아노 리사이틀 시리즈' }), base({ id: 4, title: '오페라 갈라' })],
      1,
    );
    expect(result).toHaveLength(1);
    expect(result[0].candidate.id).toBe(3);
    expect(result[0].reason).toBe('GENRE');
  });
});
