import { deckImageKeys, sanitizeDeck } from '@/onchurch/worship-ppt/worship-slides';

const allow = (key: string) => key.startsWith('prod/onchurch/hymnal/') || key.startsWith('prod/onchurch/worship-ppt/3/7/');

describe('worship-slides sanitizeDeck', () => {
  it('바른 슬라이드 데이터는 그대로 두고 모르는 값은 버린다', () => {
    const deck = sanitizeDeck(
      {
        version: 1,
        title: '주일 예배',
        extra: 'x',
        slides: [
          {
            bg: 'ffffff',
            elements: [
              {
                type: 'text',
                x: 1,
                y: 1,
                w: 5,
                h: 1,
                paras: [{ text: '찬송', bold: true, after: 10, junk: 1 }],
                size: 40,
                color: '112233',
                font: 'Comic Sans',
                align: 'center',
                valign: 'middle',
                onclick: 'x',
              },
              { type: 'image', src: 'prod/onchurch/hymnal/decrecendo-wide/003/001.png', x: 0, y: 0, w: 13.33, h: 7.5 },
              { type: 'rect', x: 0, y: 0, w: 13.33, h: 0.22, fill: 'abcdef' },
            ],
          },
        ],
      },
      allow,
    );
    expect(deck).toEqual({
      version: 1,
      title: '주일 예배',
      slides: [
        {
          bg: 'FFFFFF',
          elements: [
            {
              type: 'text',
              x: 1,
              y: 1,
              w: 5,
              h: 1,
              paras: [{ text: '찬송', bold: true, after: 10 }],
              size: 40,
              color: '112233',
              font: '맑은 고딕',
              align: 'center',
              valign: 'middle',
            },
            { type: 'image', src: 'prod/onchurch/hymnal/decrecendo-wide/003/001.png', x: 0, y: 0, w: 13.33, h: 7.5 },
            { type: 'rect', x: 0, y: 0, w: 13.33, h: 0.22, fill: 'ABCDEF' },
          ],
        },
      ],
    });
    expect(deckImageKeys(deck)).toEqual(['prod/onchurch/hymnal/decrecendo-wide/003/001.png']);
  });

  it('다른 교회 그림·잘못된 색·빈 슬라이드는 거절한다', () => {
    const image = (src: string) => ({ slides: [{ bg: 'FFFFFF', elements: [{ type: 'image', src, x: 0, y: 0, w: 1, h: 1 }] }] });
    expect(() => sanitizeDeck(image('prod/onchurch/worship-ppt/4/9/img.png'), allow)).toThrow('쓸 수 없는 그림이에요.');
    expect(() => sanitizeDeck({ slides: [{ bg: 'red', elements: [] }] }, allow)).toThrow('색이 잘못됐어요.');
    expect(() => sanitizeDeck({ slides: [] }, allow)).toThrow('슬라이드는 1~300장까지 만들 수 있어요.');
    expect(() => sanitizeDeck({ slides: [{ bg: 'FFFFFF', elements: [{ type: 'video' }] }] }, allow)).toThrow('알 수 없는 요소예요.');
  });
});
