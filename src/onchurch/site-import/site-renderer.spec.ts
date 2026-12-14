import { looksScriptRendered } from '@/onchurch/site-import/site-renderer';

describe('looksScriptRendered', () => {
  it('빈 root 와 스크립트만 있는 HTML 은 JS 로 그리는 사이트', () => {
    expect(looksScriptRendered('<html><head><script src="/main.js"></script></head><body><div id="root"></div></body></html>', 0)).toBe(true);
  });

  it('링크가 충분하면 보통 사이트', () => {
    expect(looksScriptRendered('<html><body><script>var a=1</script><div id="root"></div></body></html>', 5)).toBe(false);
  });

  it('스크립트가 없으면 그려 볼 필요가 없다', () => {
    expect(looksScriptRendered('<html><body><p>준비 중입니다</p></body></html>', 0)).toBe(false);
  });

  it('본문 글이 많으면(2000자 이상) 보통 사이트', () => {
    expect(looksScriptRendered(`<html><body><script></script><p>${'가'.repeat(2000)}</p></body></html>`, 1)).toBe(false);
  });
});
