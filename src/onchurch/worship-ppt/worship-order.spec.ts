import { normalizeWorshipOrder } from '@/onchurch/worship-ppt/worship-order';

/**
 * GPT 가 돌려준 예배 순서 JSON 정리
 * 기대:
 * - 공백을 정리하고, 빈 값은 null, 날짜는 YYYY-MM-DD 로 맞춘다
 * - 순서 이름이 없는 줄·순서가 하나도 없는 예배는 버린다
 * - 모양이 완전히 다른 값이 와도 오류 없이 빈 결과를 준다
 */
describe('normalizeWorshipOrder', () => {
  it('공백·빈 값·날짜를 정리한다', () => {
    expect(
      normalizeWorshipOrder({
        churchName: ' 참빛교회 ',
        serviceDate: '2026.11.9',
        services: [
          {
            name: '주일  예배',
            items: [
              { item: ' 찬송 ', detail: '21장  다 찬양하여라', leader: '' },
              { item: '대표기도', detail: null, leader: '김철수 장로' },
              { item: '', detail: '버려지는 줄' },
            ],
          },
        ],
      }),
    ).toEqual({
      churchName: '참빛교회',
      serviceDate: '2026-11-09',
      services: [
        {
          name: '주일 예배',
          items: [
            { item: '찬송', detail: '21장 다 찬양하여라', leader: null },
            { item: '대표기도', detail: null, leader: '김철수 장로' },
          ],
        },
      ],
    });
  });

  it('이름 없는 예배는 번호로 부르고, 순서가 없는 예배는 버린다', () => {
    const result = normalizeWorshipOrder({
      services: [
        { name: '새벽 예배', items: [] },
        { name: null, items: [{ item: '축도' }] },
      ],
    });
    expect(result.services).toEqual([{ name: '예배 1', items: [{ item: '축도', detail: null, leader: null }] }]);
  });

  it('잘못된 날짜는 null', () => {
    expect(normalizeWorshipOrder({ serviceDate: '11월 9일' }).serviceDate).toBeNull();
    expect(normalizeWorshipOrder({ serviceDate: '2026-13-40' }).serviceDate).toBeNull();
  });

  it('모양이 다른 값이면 빈 결과', () => {
    const empty = { churchName: null, serviceDate: null, services: [] };
    expect(normalizeWorshipOrder(null)).toEqual(empty);
    expect(normalizeWorshipOrder([1, 2])).toEqual(empty);
    expect(normalizeWorshipOrder({ services: 'x' })).toEqual(empty);
    expect(normalizeWorshipOrder({ services: [null, { items: [null, 'x'] }] })).toEqual(empty);
  });
});
