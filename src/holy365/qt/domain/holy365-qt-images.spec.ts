import { HOLY365_QT_MAX_IMAGES, isQtImageUrl, qtImagePath, sanitizeQtImages } from '@/holy365/qt/domain/holy365-qt-images';

const URL_OF = (userId: number, name = 'abc.1700000000000.webp') => `https://artinfo.s3.ap-northeast-2.amazonaws.com/upload/holy365/qt/${userId}/${name}`;

describe('qtImagePath', () => {
  it('holy365/qt/{userId}/{random}.{now}.webp', () => {
    expect(qtImagePath(7, 'a1b2', 1700000000000)).toBe('holy365/qt/7/a1b2.1700000000000.webp');
  });
});

describe('isQtImageUrl — 내가 우리 버킷 QT 경로에 올린 사진만', () => {
  it('내 QT 사진은 통과', () => {
    expect(isQtImageUrl(URL_OF(7), 7)).toBe(true);
  });

  it('남의 사진 · 피드 사진 · 외부 주소 · 이상한 값은 거부', () => {
    expect(isQtImageUrl(URL_OF(8), 7)).toBe(false);
    expect(isQtImageUrl('https://artinfo.s3.ap-northeast-2.amazonaws.com/upload/holy365/feed/7/abc.1.webp', 7)).toBe(false);
    expect(isQtImageUrl('https://evil.com/upload/holy365/qt/7/abc.1.webp', 7)).toBe(false);
    expect(isQtImageUrl('not a url', 7)).toBe(false);
  });
});

describe('sanitizeQtImages', () => {
  it('중복은 한 번만, 순서 유지', () => {
    expect(sanitizeQtImages([URL_OF(7, 'b.1.webp'), URL_OF(7, 'a.1.webp'), URL_OF(7, 'b.1.webp')], 7)).toEqual([URL_OF(7, 'b.1.webp'), URL_OF(7, 'a.1.webp')]);
  });

  it('6장까지', () => {
    expect(HOLY365_QT_MAX_IMAGES).toBe(6);
    const seven = Array.from({ length: 7 }, (_, i) => URL_OF(7, `${i}.1.webp`));
    expect(sanitizeQtImages(seven, 7)).toBeNull();
    expect(sanitizeQtImages(seven.slice(0, 6), 7)).toHaveLength(6);
  });

  it('하나라도 허용되지 않은 주소나 문자열이 아니면 null', () => {
    expect(sanitizeQtImages([URL_OF(7), URL_OF(8)], 7)).toBeNull();
    expect(sanitizeQtImages([URL_OF(7), 3], 7)).toBeNull();
    expect(sanitizeQtImages('x', 7)).toBeNull();
  });

  it('빈 배열은 빈 배열', () => {
    expect(sanitizeQtImages([], 7)).toEqual([]);
  });
});
