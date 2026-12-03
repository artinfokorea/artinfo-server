import { buildAuthorizeUrl, HOLY365_SNS_PROVIDER, isCallbackUri, isEnabledSnsProvider } from '@/holy365/auth/domain/service/holy365-oauth';

describe('buildAuthorizeUrl — 제공자 로그인 화면 주소', () => {
  const params = { clientId: 'cid', redirectUri: 'http://localhost:3000/ko/auth/callback/google', state: 'st8' };

  it('구글 — openid email profile 범위', () => {
    const url = new URL(buildAuthorizeUrl(HOLY365_SNS_PROVIDER.GOOGLE, params));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id')).toBe('cid');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3000/ko/auth/callback/google');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('state')).toBe('st8');
  });

  it('카카오', () => {
    const url = new URL(buildAuthorizeUrl(HOLY365_SNS_PROVIDER.KAKAO, params));
    expect(url.origin + url.pathname).toBe('https://kauth.kakao.com/oauth/authorize');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('state')).toBe('st8');
  });

  it('네이버', () => {
    const url = new URL(buildAuthorizeUrl(HOLY365_SNS_PROVIDER.NAVER, params));
    expect(url.origin + url.pathname).toBe('https://nid.naver.com/oauth2.0/authorize');
    expect(url.searchParams.get('client_id')).toBe('cid');
    expect(url.searchParams.get('state')).toBe('st8');
  });
});

describe('isEnabledSnsProvider — 로그인은 구글만', () => {
  it('google 만 된다', () => {
    expect(isEnabledSnsProvider('google')).toBe(true);
    expect(isEnabledSnsProvider('kakao')).toBe(false);
    expect(isEnabledSnsProvider('naver')).toBe(false);
    expect(isEnabledSnsProvider('apple')).toBe(false);
  });
});

describe('isCallbackUri — 도메인은 보지 않고 콜백 주소 형식만', () => {
  it('어느 도메인이든 http(s) 의 /{lang}/auth/callback/{provider} 면 통과', () => {
    expect(isCallbackUri('https://holy365-front.vercel.app/ko/auth/callback/google')).toBe(true);
    expect(isCallbackUri('http://localhost:3000/ko/auth/callback/google')).toBe(true);
    expect(isCallbackUri('https://anything.example/en/auth/callback/google')).toBe(true);
  });

  it('경로가 다르거나 http(s) 가 아니거나 주소가 아니면 거부', () => {
    expect(isCallbackUri('https://holy365-front.vercel.app/ko/other')).toBe(false);
    expect(isCallbackUri('javascript:alert(1)//ko/auth/callback/google')).toBe(false);
    expect(isCallbackUri('not a url')).toBe(false);
  });
});
