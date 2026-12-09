import * as fs from 'fs';
import * as path from 'path';
import { isNationalChorusRecruitment, parseNationalChorusNoticeDetail, parseNationalChorusNoticeList } from './nationalchorus-notice.parser';

/**
 * 스펙 (실제 페이지 픽스처, 2026-12-09 기준 국립합창단 공지사항 — MangBoard 게시판):
 * 1) 목록 1페이지는 고정 글 11건 + 일반 9건 = 20행. 제목 앞 '[공지]' 같은 분류는 떼고, 엔티티는 풀고, 고정 글은 pinned
 * 2) 2페이지는 일반 20행 (고정 글은 1페이지에만)
 * 3) 상세: 제목 · 등록일 · 본문 이미지(공고문) · 첨부(응시원서·과제곡) 이름. 본문의 흰 글씨(검색용 숨은 글)와 채용 사이트 링크 안내는 본문 글로 치지 않는다
 * 4) 제목 조건: 단원·지휘자·반주자 중 하나와 모집·채용·선발 중 하나. 전형 단계·결과 안내, 합창 아카데미(청년교육단원), 직원 채용은 제외
 */
const fixture = (name: string) => fs.readFileSync(path.join(__dirname, '__fixtures__', name), 'utf8');

describe('parseNationalChorusNoticeList', () => {
  it('1페이지: 고정 글과 일반 글을 읽고 고정 글은 pinned 로 표시한다', () => {
    const rows = parseNationalChorusNoticeList(fixture('list-2026-12-09-p1.html'));
    expect(rows).toHaveLength(20);
    expect(rows.filter(r => r.pinned).map(r => r.id)).toEqual(['727', '726', '725', '724', '723', '722', '721', '720', '715', '691', '686']);
    expect(rows[0]).toEqual({
      id: '727',
      title: '2027년도 신입단원 모집 공고',
      registeredAt: '2026-12-07',
      pinned: true,
      url: 'http://nationalchorus.or.kr/notice-2/?vid=727',
    });
    expect(rows[4].title).toBe('제210회 정기연주회 <헨델 메시아> 출연진 변경 및 예매 취소 방법 안내');
    expect(rows[11]).toEqual({
      id: '719',
      title: '국립합창단 4차 직원 채용 2차 면접전형 합격자 공고',
      registeredAt: '2026-08-21',
      pinned: false,
      url: 'http://nationalchorus.or.kr/notice-2/?vid=719',
    });
    expect(rows.filter(r => !r.pinned).map(r => r.registeredAt)).toEqual([
      '2026-08-21',
      '2026-08-14',
      '2026-08-10',
      '2026-08-07',
      '2026-07-23',
      '2026-06-23',
      '2026-06-18',
      '2026-05-28',
      '2026-05-22',
    ]);
  });

  it('2페이지는 일반 글만 있다', () => {
    const rows = parseNationalChorusNoticeList(fixture('list-2026-12-09-p2.html'));
    expect(rows).toHaveLength(20);
    expect(rows.every(r => !r.pinned)).toBe(true);
    expect(rows[0]).toMatchObject({ id: '709', registeredAt: '2026-05-18' });
    expect(rows[19]).toMatchObject({ id: '689', registeredAt: '2026-01-26' });
  });

  it('표가 없으면 빈 배열', () => {
    expect(parseNationalChorusNoticeList('<html><body>점검 중</body></html>')).toEqual([]);
  });
});

describe('parseNationalChorusNoticeDetail', () => {
  it('신입단원 모집(727): 공고문 이미지 1장, 첨부 2개, 본문 글은 없음', () => {
    const detail = parseNationalChorusNoticeDetail(fixture('detail-727.html'));
    expect(detail.title).toBe('2027년도 신입단원 모집 공고');
    expect(detail.registeredAt).toBe('2026-12-07');
    expect(detail.bodyText).toBe('');
    expect(detail.images).toEqual([
      {
        url: 'http://nationalchorus.or.kr/wp-content/uploads/mangboard/2026/12/07/F1276_%EA%B5%AD%EB%A6%BD%ED%95%A9%EC%B0%BD%EB%8B%A8_2027%EB%85%84%EB%8F%84_%EC%8B%A0%EC%9E%85%EB%8B%A8%EC%9B%90_%EB%AA%A8%EC%A7%91_%EA%B3%B5%EA%B3%A0_261201.jpg',
        name: 'F1276_국립합창단_2027년도_신입단원_모집_공고_261201.jpg',
      },
    ]);
    expect(detail.attachments).toEqual(['붙임1. 2027년도 국립합창단 신입단원 응시원서 1부.hwp', '붙임2. 1차 과제곡, 지정곡 1부.pdf']);
  });

  it('부지휘자 채용(687): 공고문 이미지 3장을 순서대로 읽는다', () => {
    const detail = parseNationalChorusNoticeDetail(fixture('detail-687.html'));
    expect(detail.title).toBe('26년도 부지휘자 채용 모집 공고문');
    expect(detail.registeredAt).toBe('2026-01-16');
    expect(detail.bodyText).toBe('');
    expect(detail.images.map(i => i.name)).toEqual([
      'F1129_붙임. 26년도 부지휘자 채용 공고문 1부._1.png',
      'F1130_붙임. 26년도 부지휘자 채용 공고문 1부._2.png',
      'F1131_붙임. 26년도 부지휘자 채용 공고문 1부._3.png',
    ]);
  });

  it('흰 글씨가 아닌 본문 글은 남긴다', () => {
    const html = `<table><tr id="mb_notice_new_tr_title"><td><span>부지휘자 모집 공고</span><span>2024-02-05 10:00</span></td></tr>
      <tr id="mb_notice_new_tr_content"><td><p>접수 기간: 2월 5일 ~ 2월 19일</p><p><span style="color: rgb(255, 255, 255);">숨은 글</span></p></td></tr></table>`;
    expect(parseNationalChorusNoticeDetail(html).bodyText).toBe('접수 기간: 2월 5일 ~ 2월 19일');
  });
});

describe('isNationalChorusRecruitment', () => {
  it.each([
    '2027년도 신입단원 모집 공고',
    '26년도 부지휘자 채용 모집 공고문',
    '국립합창단 단원 모집 공고',
    '국립합창단 부지휘자 모집 공고',
    '국립합창단 단원 채용 공고',
  ])('대상: %s', title => expect(isNationalChorusRecruitment(title)).toBe(true));

  it.each([
    '2027년도 국립합창단 1차 직원 채용 공고',
    '국립합창단 직원 채용 공고',
    '2026년 국립합창단 합창아카데미 전문가 과정(청년교육단원) 모집 공고',
    '26년 부지휘자 채용 1차 전형 합격자 발표 및 2차 전형 안내',
    '26년도 단원 채용 1차 실기전형 합격자 공고 및 2차 실기시험 안내문',
    '2026년 단원 채용 1차 실기전형 시험 일시 안내문',
    '26년 부지휘자 채용 최종합격자 공고',
    '2026년 국립합창단 코코서포터즈 모집공고',
    '2024 국립합창단 청년 교육단원(전문가과정) 모집기간 연장',
  ])('제외: %s', title => expect(isNationalChorusRecruitment(title)).toBe(false));
});
