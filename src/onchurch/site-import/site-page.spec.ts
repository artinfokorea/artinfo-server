import {
  extractFrames,
  extractImages,
  extractLinks,
  extractYoutube,
  isPrivateAddress,
  normalizeDate,
  pageText,
  resolveUrl,
  sameSite,
  stripChrome,
} from '@/onchurch/site-import/site-page';

describe('site-page', () => {
  it('resolveUrl: 상대 주소를 절대 주소로, # 은 떼고 javascript 는 버린다', () => {
    expect(resolveUrl('/board/list.php?id=1#top', 'http://church.kr/index.html')).toBe('http://church.kr/board/list.php?id=1');
    expect(resolveUrl('sub.html', 'http://church.kr/a/b.html')).toBe('http://church.kr/a/sub.html');
    expect(resolveUrl('javascript:void(0)', 'http://church.kr/')).toBeNull();
    expect(resolveUrl('mailto:a@b.c', 'http://church.kr/')).toBeNull();
    expect(resolveUrl('#', 'http://church.kr/')).toBeNull();
  });

  it('sameSite: www 유무는 같은 사이트', () => {
    expect(sameSite('http://www.church.kr/a', 'https://church.kr/')).toBe(true);
    expect(sameSite('http://other.kr/', 'http://church.kr/')).toBe(false);
  });

  it('extractLinks: 같은 사이트 링크만, 파일·로그인 제외, 겹치면 하나', () => {
    const html = `
      <a href="/about.html">교회 소개</a>
      <a href="/about.html"><img alt="소개"></a>
      <a href="http://other.kr/x">다른 곳</a>
      <a href="/files/a.pdf">주보 PDF</a>
      <a href="/bbs/login.php">로그인</a>
      <a href=/sermon/list.php?page=1><img src="m.png" alt="설교 말씀"></a>`;
    expect(extractLinks(html, 'http://www.church.kr/')).toEqual([
      { text: '교회 소개', url: 'http://www.church.kr/about.html' },
      { text: '설교 말씀', url: 'http://www.church.kr/sermon/list.php?page=1' },
    ]);
  });

  it('extractFrames: 같은 사이트 프레임만', () => {
    expect(extractFrames('<frame src="main.html"><iframe src="https://www.youtube.com/embed/abc"></iframe>', 'http://church.kr/')).toEqual([
      'http://church.kr/main.html',
    ]);
  });

  it('extractImages: jpg·png·webp 만, 아이콘·버튼 제외, 상대 주소 처리', () => {
    const html = `<img src="/data/p1.jpg"><img data-src="/data/p2.png" src="loading.gif"><img src="/img/btn_more.png"><img src="/img/x.gif">`;
    expect(extractImages(html, 'http://church.kr/bbs/')).toEqual(['http://church.kr/data/p1.jpg', 'http://church.kr/data/p2.png']);
  });

  it('extractYoutube: embed·youtu.be 를 watch 주소로', () => {
    expect(extractYoutube('<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0">')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(extractYoutube('https://youtu.be/dQw4w9WgXcQ')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(extractYoutube('https://www.youtube.com/@church')).toBeNull();
  });

  it('pageText: 스크립트 빼고 줄 구조 유지', () => {
    const html = `<html><head><title>t</title></head><body><script>var a=1</script><p>주일 예배&nbsp;오전 11시</p><div>서울시 <a href="/m">지도</a></div></body></html>`;
    expect(pageText(html)).toBe('주일 예배 오전 11시\n서울시 지도');
  });

  it('stripChrome: 홈에도 있거나 절반 이상 글에 나오는 줄·사진을 뺀다', () => {
    const home = { text: '교회소개\n설교\n오시는길', images: ['http://c.kr/logo.jpg'] };
    const pages = [
      { text: '교회소개\n저작권 2024\n첫 번째 본문', images: ['http://c.kr/logo.jpg', 'http://c.kr/foot.jpg', 'http://c.kr/1.jpg'] },
      { text: '설교\n저작권 2024\n두 번째 본문', images: ['http://c.kr/foot.jpg', 'http://c.kr/2.jpg'] },
      { text: '저작권 2024\n세 번째 본문', images: ['http://c.kr/foot.jpg'] },
    ];
    expect(stripChrome(pages, home)).toEqual([
      { text: '첫 번째 본문', images: ['http://c.kr/1.jpg'] },
      { text: '두 번째 본문', images: ['http://c.kr/2.jpg'] },
      { text: '세 번째 본문', images: [] },
    ]);
  });

  it('stripChrome: 글이 2개 이하면 홈과 같은 것만 뺀다', () => {
    const home = { text: '메뉴', images: [] };
    expect(
      stripChrome(
        [
          { text: '메뉴\n본문', images: ['a.jpg'] },
          { text: '본문', images: ['a.jpg'] },
        ],
        home,
      ),
    ).toEqual([
      { text: '본문', images: ['a.jpg'] },
      { text: '본문', images: ['a.jpg'] },
    ]);
  });

  it('normalizeDate', () => {
    expect(normalizeDate('2024.3.5')).toBe('2024-03-05');
    expect(normalizeDate('2024년 12월 1일')).toBe('2024-12-01');
    expect(normalizeDate('2024-13-01')).toBeNull();
    expect(normalizeDate(null)).toBeNull();
  });

  it('isPrivateAddress: 내부망·루프백은 막고 공인 주소는 통과', () => {
    expect(isPrivateAddress('127.0.0.1')).toBe(true);
    expect(isPrivateAddress('10.1.2.3')).toBe(true);
    expect(isPrivateAddress('172.20.0.1')).toBe(true);
    expect(isPrivateAddress('192.168.0.1')).toBe(true);
    expect(isPrivateAddress('169.254.169.254')).toBe(true);
    expect(isPrivateAddress('::1')).toBe(true);
    expect(isPrivateAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateAddress('fd00::1')).toBe(true);
    expect(isPrivateAddress('211.234.10.1')).toBe(false);
    expect(isPrivateAddress('2001:4860:4860::8888')).toBe(false);
  });
});
