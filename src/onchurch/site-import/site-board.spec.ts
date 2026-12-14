import { cleanTitle, entriesByShape, findDate, linkShape, pageUrlTemplate } from '@/onchurch/site-import/site-board';

describe('linkShape', () => {
  it('숫자만 다른 글 주소는 같은 모양, 쪽 번호는 무시', () => {
    expect(linkShape('http://a.kr/sermon/view.php?id=12&page=3')).toBe('a.kr/sermon/view.php?id={n}');
    expect(linkShape('http://www.a.kr/sermon/view.php?id=9')).toBe('a.kr/sermon/view.php?id={n}');
    expect(linkShape('https://a.kr/sermons/69')).toBe('a.kr/sermons/{n}?');
    expect(linkShape('http://a.kr/bbs/board.php?bo_table=sermon&wr_id=5&page=2')).toBe('a.kr/bbs/board.php?bo_table=sermon&wr_id={n}');
  });

  it('게시판 이름 값이 다르면 다른 모양', () => {
    expect(linkShape('http://a.kr/bbs/board.php?bo_table=notice&wr_id=5')).not.toBe(linkShape('http://a.kr/bbs/board.php?bo_table=sermon&wr_id=5'));
  });

  it('목록 주소와 글 주소는 다른 모양', () => {
    expect(linkShape('http://a.kr/bbs/board.php?bo_table=sermon&page=3')).toBe('a.kr/bbs/board.php?bo_table=sermon');
  });
});

describe('pageUrlTemplate', () => {
  it('쿼리의 쪽 번호', () => {
    expect(pageUrlTemplate('http://a.kr/list.php?bo_table=s&page=2', 2)?.(7)).toBe('http://a.kr/list.php?bo_table=s&page=7');
  });

  it('경로의 쪽 번호', () => {
    expect(pageUrlTemplate('http://a.kr/board/sermon/list/2', 2)?.(5)).toBe('http://a.kr/board/sermon/list/5');
  });

  it('쪽 번호 자리가 없으면 null', () => {
    expect(pageUrlTemplate('http://a.kr/list.php?start=20', 2)).toBeNull();
  });
});

describe('findDate·cleanTitle', () => {
  it('여러 날짜 모양을 읽는다', () => {
    expect(findDate('조회 12 · 2026.12.07')).toBe('2026-12-07');
    expect(findDate('2026년 3월 1일')).toBe('2026-03-01');
    expect(findDate('홍길동 26-11-29 34')).toBe('2026-11-29');
    expect(findDate('02-123-4567')).toBeNull();
  });

  it('제목에서 표시·날짜를 뗀다', () => {
    expect(cleanTitle('▶ 하나님은 무덤덤하지 않으십니다 2026-12-12')).toBe('하나님은 무덤덤하지 않으십니다');
  });
});

describe('entriesByShape', () => {
  it('같은 모양의 글 링크와 그 줄의 날짜를 뽑는다', () => {
    const html = `<a href="/sermon/list.php?page=3">3</a>
      <tr><td><a href="/sermon/view.php?id=20&amp;page=2">사랑</a></td><td>2026-01-04</td></tr>
      <tr><td><a href="/sermon/view.php?id=19&amp;page=2">믿음</a></td><td>2025.12.28</td></tr>
      <a href="/about.html">소개</a>`;
    expect(entriesByShape(html, 'http://a.kr/sermon/list.php?page=2', new Set(['a.kr/sermon/view.php?id={n}']))).toEqual([
      { url: 'http://a.kr/sermon/view.php?id=20&page=2', title: '사랑', date: '2026-01-04' },
      { url: 'http://a.kr/sermon/view.php?id=19&page=2', title: '믿음', date: '2025-12-28' },
    ]);
  });
});
