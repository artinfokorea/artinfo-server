import { decodeHtml, normalizeSourceUrl } from '@/onchurch/site-import/site-fetcher';

describe('site-fetcher', () => {
  it('normalizeSourceUrl: http 를 붙이고 # 을 뗀다', () => {
    expect(normalizeSourceUrl(' church.kr ')).toBe('http://church.kr/');
    expect(normalizeSourceUrl('https://www.church.kr/main#top')).toBe('https://www.church.kr/main');
  });

  it('normalizeSourceUrl: 이상한 주소·포트·계정은 거절', () => {
    expect(() => normalizeSourceUrl('localhost')).toThrow();
    expect(() => normalizeSourceUrl('ftp://church.kr')).toThrow();
    expect(() => normalizeSourceUrl('http://church.kr:8080')).toThrow();
    expect(() => normalizeSourceUrl('http://user:pw@church.kr')).toThrow();
  });

  it('decodeHtml: meta 의 euc-kr 을 읽는다', () => {
    // "교회" 를 EUC-KR 로: B1B3 C8B8
    const html = Buffer.concat([Buffer.from('<meta charset="euc-kr"><p>'), Buffer.from([0xb1, 0xb3, 0xc8, 0xb8]), Buffer.from('</p>')]);
    expect(decodeHtml(html, 'text/html')).toBe('<meta charset="euc-kr"><p>교회</p>');
  });

  it('decodeHtml: 선언이 없으면 UTF-8, 깨지면 EUC-KR', () => {
    expect(decodeHtml(Buffer.from('<p>교회</p>'), 'text/html')).toBe('<p>교회</p>');
    expect(decodeHtml(Buffer.from([0xb1, 0xb3, 0xc8, 0xb8]), 'text/html')).toBe('교회');
  });
});
