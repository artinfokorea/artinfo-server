import * as fs from 'fs';
import * as path from 'path';
import { parseGongjuNoticeDetail, parseGongjuNoticeList, pickGongjuNoticeAttachment } from './gongju-notice.parser';

/**
 * 스펙 (실제 페이지 픽스처, 2026-12-01 기준 공주시충남교향악단 공지사항):
 * 1) 목록 1페이지는 일반 글 10행 (고정 공지 없음). 첨부가 하나인 글은 상세 링크가 없어 제목의 fn_search_detail 에서 nttId 를 읽는다
 * 2) 상세: 제목('새글' 표시 제거) · 작성자 · 등록일 · 본문 · 첨부 4개(파일명 뒤 크기 제거, '내려받기'·'바로보기' 링크는 세지 않음)
 * 3) 공고문 고르기: 공고문은 PDF, HWPX 는 제출 서식이므로 확장자보다 이름의 '공고' 가 먼저다. 서식·악보만 있으면 고르지 않는다
 */
const fixture = (name: string) => fs.readFileSync(path.join(__dirname, '__fixtures__', name), 'utf8');

describe('parseGongjuNoticeList', () => {
  it('목록 1페이지의 일반 글 10행을 읽는다', () => {
    const rows = parseGongjuNoticeList(fixture('list-2026-12-01-p1.html'));
    expect(rows).toHaveLength(10);
    expect(rows.every(r => !r.pinned)).toBe(true);
    expect(rows[0]).toEqual({
      id: 'B000000333653Gf0hC2h',
      title: '2026년 하반기 공주시충남교향악단 단원 추가 채용 공고',
      registeredAt: '2026-11-30',
      pinned: false,
      url: 'https://www.gongju.go.kr/bbs/BBSMSTR_000000000730/view.do?nttId=B000000333653Gf0hC2h',
    });
    expect(rows[2].id).toBe('B000000333651Lt8uI6g');
    expect(rows.map(r => r.registeredAt)).toEqual([
      '2026-11-30',
      '2026-10-01',
      '2026-09-15',
      '2026-08-19',
      '2026-08-14',
      '2026-08-06',
      '2026-07-24',
      '2026-06-23',
      '2026-02-06',
      '2026-01-20',
    ]);
  });

  it('표가 없으면 빈 배열', () => {
    expect(parseGongjuNoticeList('<html><body>점검 중</body></html>')).toEqual([]);
  });
});

describe('parseGongjuNoticeDetail', () => {
  const detail = parseGongjuNoticeDetail(fixture('detail-B000000333653Gf0hC2h.html'));

  it('제목·작성자·등록일·본문을 읽는다', () => {
    expect(detail.title).toBe('2026년 하반기 공주시충남교향악단 단원 추가 채용 공고');
    expect(detail.department).toBe('충남교향악단');
    expect(detail.registeredAt).toBe('2026-11-30');
    const lines = detail.bodyText.split('\n');
    expect(lines[0]).toBe('공주시충남교향악단 단원 채용계획을 다음과 같이 공고하오니 유능한 인재의 많은 응모 바랍니다.');
    expect(lines).toContain('가. 모집분야 및 인원: 3명(바이올린 상임, 베이스 상임, 악보담당)');
    expect(detail.bodyText).not.toContain('\n\n\n');
  });

  it('첨부 4개의 이름·확장자·다운로드 URL 을 읽는다', () => {
    const url = (sn: number) => `https://www.gongju.go.kr/cmm/fms/FileDown.do?atchFileId=FILE_0000144390Tu3rO&fileSn=${sn}`;
    expect(detail.attachments).toEqual([
      { name: '[공고문] 2026년 하반기 공주시충남교향악단 단원 채용 공고.pdf', ext: 'pdf', url: url(0) },
      { name: '[붙임 1] 응시자 제출서류.hwpx', ext: 'hwpx', url: url(1) },
      { name: '[붙임 2] 채용서류 반환에 대한 고지.hwpx', ext: 'hwpx', url: url(2) },
      { name: '2026년 공주시 충남교향악단 예능단원 실기심사 과제곡 목록 및 악보(최종).pdf', ext: 'pdf', url: url(3) },
    ]);
  });
});

describe('pickGongjuNoticeAttachment', () => {
  const file = (name: string) => ({ name, ext: name.slice(name.lastIndexOf('.') + 1), url: name });

  it('HWPX 서식이 있어도 PDF 공고문을 고른다', () => {
    const { attachments } = parseGongjuNoticeDetail(fixture('detail-B000000333653Gf0hC2h.html'));
    expect(pickGongjuNoticeAttachment(attachments)?.name).toBe('[공고문] 2026년 하반기 공주시충남교향악단 단원 채용 공고.pdf');
  });

  it('공고문이 HWP 와 PDF 둘 다 있으면 HWP 를 고른다', () => {
    expect(pickGongjuNoticeAttachment([file('채용 공고.pdf'), file('채용 공고.hwp')])?.name).toBe('채용 공고.hwp');
  });

  it("'공고' 가 없으면 서식·악보가 아닌 문서를 고르고, 서식·악보·zip 뿐이면 고르지 않는다", () => {
    expect(pickGongjuNoticeAttachment([file('응시자 제출서류.hwpx'), file('단원 채용 계획.pdf')])?.name).toBe('단원 채용 계획.pdf');
    expect(
      pickGongjuNoticeAttachment([file('응시자 제출서류.hwpx'), file('채용서류 반환에 대한 고지.hwpx'), file('과제곡 목록 및 악보.pdf'), file('공고.zip')]),
    ).toBeUndefined();
  });
});
