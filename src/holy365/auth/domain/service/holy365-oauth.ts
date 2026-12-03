export enum HOLY365_SNS_PROVIDER {
  GOOGLE = 'google',
  KAKAO = 'kakao',
  NAVER = 'naver',
}

/** 로그인은 구글만 연다 — 카카오 · 네이버(· 애플)는 키가 있어도 막는다 */
export const HOLY365_ENABLED_SNS: string[] = [HOLY365_SNS_PROVIDER.GOOGLE];

export function isEnabledSnsProvider(provider: string): boolean {
  return HOLY365_ENABLED_SNS.includes(provider);
}

export interface Holy365AuthorizeParams {
  clientId: string;
  redirectUri: string;
  state: string;
}

const AUTHORIZE_ENDPOINTS: Record<HOLY365_SNS_PROVIDER, string> = {
  [HOLY365_SNS_PROVIDER.GOOGLE]: 'https://accounts.google.com/o/oauth2/v2/auth',
  [HOLY365_SNS_PROVIDER.KAKAO]: 'https://kauth.kakao.com/oauth/authorize',
  [HOLY365_SNS_PROVIDER.NAVER]: 'https://nid.naver.com/oauth2.0/authorize',
};

/** 웹 OAuth(authorization code) — 제공자 로그인 화면 주소. 콜백에서 받은 code 는 서버가 client secret 으로 교환한다 */
export function buildAuthorizeUrl(provider: HOLY365_SNS_PROVIDER, { clientId, redirectUri, state }: Holy365AuthorizeParams): string {
  const url = new URL(AUTHORIZE_ENDPOINTS[provider]);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', state);
  if (provider === HOLY365_SNS_PROVIDER.GOOGLE) {
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('prompt', 'select_account');
  }

  return url.toString();
}

/** 콜백 주소 형식만 확인 — 도메인은 보지 않는다. 구글이 콘솔에 등록된 리디렉션 URI 로만 code 를 보내므로 출처 확인은 구글에 맡긴다 */
export function isCallbackUri(redirectUri: string): boolean {
  try {
    const url = new URL(redirectUri);

    return (url.protocol === 'https:' || url.protocol === 'http:') && /^\/[a-z]{2}(-[A-Za-z]+)?\/auth\/callback\/[a-z]+$/.test(url.pathname);
  } catch {
    return false;
  }
}
