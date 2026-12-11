import { buildWorshipDeck, deckFileName, findBlocks, parseReferences, renderDeckPptx, worshipTemplate } from '@/onchurch/worship-ppt/worship-deck';

const catalog = { readings: { 12: ['인도자: 여호와는 나의 목자시니', '회중: 내게 부족함이 없으리로다'] }, hymnPages: [1, 2, 2], creed: ['전능하사', '아멘'] };

describe('worship-deck', () => {
  const release = process.release;
  afterAll(() => Object.defineProperty(process, 'release', { value: release, configurable: true }));

  it('성경 장절 표기를 범위로 읽는다', () => {
    expect(parseReferences('시편 23:1-6')).toEqual([{ book: 18, fromChapter: 23, from: 1, toChapter: 23, to: 6 }]);
    expect(parseReferences('요 3장 16절')).toEqual([{ book: 42, fromChapter: 3, from: 16, toChapter: 3, to: 16 }]);
    expect(parseReferences('시편 23편')).toEqual([{ book: 18, fromChapter: 23, from: 1, toChapter: 23, to: null }]);
  });

  it('찬송은 악보, 교독문은 본문, 사도신경은 신앙고백을 넣는다', () => {
    const none = new Map();
    expect(findBlocks({ item: '찬송', detail: '3장' }, catalog, none)).toEqual([{ title: '새찬송가 3장', hymn: 3, pages: 2 }]);
    expect(findBlocks({ item: '교독문', detail: '12번' }, catalog, none)).toEqual([{ title: '교독문 12번', paragraphs: catalog.readings[12] }]);
    expect(findBlocks({ item: '신앙고백', detail: '사도신경' }, catalog, none)).toEqual([{ title: '사도신경', paragraphs: ['전능하사', '아멘'] }]);
    // 자료가 없는 교독문·장 번호는 제목 슬라이드만 남긴다.
    expect(findBlocks({ item: '교독문', detail: '99번' }, catalog, none)).toEqual([]);
    expect(findBlocks({ item: '찬송', detail: '700장' }, catalog, none)).toEqual([]);
  });

  it('성경봉독은 불러온 본문이 있을 때만 넣고, 설교 옆 장절은 넣지 않는다', () => {
    const verses = new Map([['시편 23:1-2', { paragraphs: ['1 여호와는 나의 목자시니', '2 그가 나를'], missing: [], truncated: false }]]);
    expect(findBlocks({ item: '성경봉독', detail: '시편 23:1-2' }, catalog, verses)).toEqual([
      { title: '시편 23:1-2', paragraphs: ['1 여호와는 나의 목자시니', '2 그가 나를'], verses: true },
    ]);
    expect(findBlocks({ item: '설교', detail: '선한 목자 (시편 23:1-2)' }, catalog, verses)).toEqual([]);
    expect(findBlocks({ item: '성경봉독', detail: '요한복음 3:16' }, catalog, verses)).toEqual([]);
  });

  it('파일 이름에서 쓸 수 없는 글자를 뺀다', () => {
    expect(deckFileName('2026-12-13', '주일 1부/2부 예배')).toBe('2026-12-13 주일 1부2부 예배.pptx');
    expect(deckFileName('', '')).toBe('예배.pptx');
  });

  it('표지·순서·악보·교독문 슬라이드 데이터를 만들고 pptx 로 옮긴다', async () => {
    // pptxgenjs 는 Node 에서 import('node:fs') 를 부르는데 jest VM 은 동적 import 를 막는다. 이미지가 모두 data URL 이라 필요 없으므로 Node 감지를 끈다.
    Object.defineProperty(process, 'release', { value: { name: 'jest' }, configurable: true });
    const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    const deck = buildWorshipDeck({
      churchName: '온교회',
      serviceName: '주일 예배',
      serviceDate: '2026-12-13',
      template: worshipTemplate('night', { main: '#123456', point: '#abcdef' }),
      logo: { key: 'prod/onchurch/worship-ppt/3/7/logo.png', ratio: 2 },
      hymnKey: (hymn, page) => `hymn/${hymn}/${page}.png`,
      items: [
        { item: '찬송', detail: '3장', leader: '다같이', blocks: [{ title: '새찬송가 3장', hymn: 3, pages: 2 }] },
        { item: '교독문', detail: '12번', leader: null, blocks: [{ title: '교독문 12번', paragraphs: catalog.readings[12] }] },
        { item: '축도', detail: null, leader: null, blocks: [] },
      ],
    });
    // 표지 1 + 찬송 제목 1 + 악보 2 + 교독문 제목 1 + 교독문 1 + 축도 1
    expect(deck.slides).toHaveLength(7);
    expect(deck.title).toBe('온교회 주일 예배');
    expect(deck.slides[0].bg).toBe('14213D');
    expect(deck.slides[0].elements.filter(e => e.type === 'image').map(e => (e as { src: string }).src)).toEqual(['prod/onchurch/worship-ppt/3/7/logo.png']);
    expect(deck.slides[2].elements).toEqual([{ type: 'image', src: 'hymn/3/1.png', x: 0, y: 0, w: 13.33, h: 7.5 }]);
    expect(deck.slides[6].elements).toEqual([
      {
        type: 'text',
        x: 0.8,
        y: 2,
        w: expect.closeTo(11.73, 5),
        h: 3,
        paras: [{ text: '축도' }],
        size: 66,
        color: 'FFFFFF',
        font: '맑은 고딕',
        bold: true,
        align: 'center',
        valign: 'middle',
      },
    ]);

    const loadImage = jest.fn().mockResolvedValue(pixel);
    const buffer = await renderDeckPptx(deck, loadImage);
    expect(loadImage.mock.calls).toEqual([['prod/onchurch/worship-ppt/3/7/logo.png'], ['hymn/3/1.png'], ['hymn/3/2.png']]);
    expect(buffer.subarray(0, 2).toString('ascii')).toBe('PK');
  });
});
