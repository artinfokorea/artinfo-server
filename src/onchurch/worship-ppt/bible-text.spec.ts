import { decodeText, findVerses, parseBible } from '@/onchurch/worship-ppt/bible-text';

/**
 * 성경 txt 읽기와 장절 찾기 (실제 성경 본문 대신 예시 문장만 쓴다)
 * 기대:
 * - 합쳐진 절, 앞 책 끝에 붙은 1:1, 절 번호 없이 나뉜 줄을 바르게 읽고 <소제목>은 뺀다
 * - 파일 이름이 아니라 본문(요 3:16)으로 번역본을 가린다
 * - 찾지 못한 절은 missing 으로 알리고, 60절을 넘으면 자르고 truncated 로 알린다
 * - UTF-8 과 CP949 를 모두 읽는다
 */
const SOURCE = [
  '창1:1 <제목> 가가',
  '창1:2-3 나나',
  '창1:4 다다',
  '창1:<소제목> 이어짐',
  '창2:1 라라',
  '창50:26 끝절출1:1 출첫절',
  '출1:2 출둘째',
  '시42:권 제목',
  '시42:1 시편글',
  '암9:15 아모스끝',
  '옵1:첫절',
  '옵1:2 둘째',
].join('\r\n');

const GEN = 0;
const EXO = 1;
const PSA = 18;
const OBA = 30;

describe('성경 본문', () => {
  const bible = parseBible(SOURCE);
  const find = (book: number, fromChapter: number, from: number, toChapter: number, to: number | null) =>
    findVerses(
      bible.verses.filter(v => v.book === book),
      { book, fromChapter, from, toChapter, to },
    );

  it('합쳐진 절·이어지는 줄·빠진 절', () => {
    expect(find(GEN, 1, 1, 1, 5)).toEqual({ paragraphs: ['1 가가', '2-3 나나', '4 다다 이어짐'], missing: ['창 1:5'], truncated: false });
  });

  it('앞 책 끝에 붙은 1:1 을 나눈다', () => {
    expect(find(GEN, 50, 26, 50, 26).paragraphs).toEqual(['26 끝절']);
    expect(find(EXO, 1, 1, 1, 2).paragraphs).toEqual(['1 출첫절', '2 출둘째']);
  });

  it('절 번호 없는 줄: 제목은 버리고 새 책의 첫 줄은 1절', () => {
    expect(find(PSA, 42, 1, 42, null).paragraphs).toEqual(['1 시편글']);
    expect(find(OBA, 1, 1, 1, 2).paragraphs).toEqual(['1 첫절', '2 둘째']);
  });

  it('장을 넘어가면 장 번호를 붙이고, 거꾸로 된 범위·없는 장은 missing', () => {
    expect(find(GEN, 1, 4, 2, 1).paragraphs).toEqual(['1:4 다다 이어짐', '2:1 라라']);
    expect(find(GEN, 1, 4, 1, 2)).toEqual({ paragraphs: [], missing: ['창 1:4-2'], truncated: false });
    expect(find(GEN, 9, 1, 9, 2).missing).toEqual(['창 9장']);
  });

  it('60절까지만 준다', () => {
    const long = parseBible(Array.from({ length: 70 }, (_, i) => `시119:${i + 1} 예시`).join('\n'));
    const result = findVerses(long.verses, { book: PSA, fromChapter: 119, from: 1, toChapter: 119, to: null });
    expect(result.paragraphs).toHaveLength(60);
    expect(result.truncated).toBe(true);
  });

  it('번역본은 본문으로 가린다', () => {
    expect(parseBible('요3:16 그를 믿는 예시 않고').version).toBe('개역개정');
    expect(parseBible('요3:16 저를 믿는 예시').version).toBe('개역한글');
    expect(bible.version).toBeNull();
  });

  it('UTF-8(BOM 포함)과 CP949 를 읽는다', () => {
    expect(decodeText(Buffer.from('﻿가나', 'utf8'))).toBe('가나');
    expect(decodeText(Buffer.from([0xb0, 0xa1, 0xb3, 0xaa]))).toBe('가나');
  });
});
