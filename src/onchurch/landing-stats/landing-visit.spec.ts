import { classifyChannel, describeEnvironment, isValidDateRange, normalizeTrack } from '@/onchurch/landing-stats/landing-visit';

const ID = '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b';

describe('classifyChannel — 방문 경로 이름', () => {
  it('광고 클릭 표시가 있으면 광고로 본다', () => {
    expect(classifyChannel({ clickId: 'google' })).toBe('구글 광고');
    expect(classifyChannel({ clickId: 'naver' })).toBe('네이버 광고');
    expect(classifyChannel({ utmSource: 'Instagram', utmMedium: 'paid_social' })).toBe('인스타·페이스북 광고');
    expect(classifyChannel({ utmSource: 'kakao', utmMedium: 'cpc' })).toBe('카카오 광고');
  });

  it('fbclid 는 일반 게시물 링크에도 붙으므로 광고로 단정하지 않는다', () => {
    expect(classifyChannel({ clickId: 'meta' })).toBe('인스타·페이스북');
    expect(classifyChannel({ utmSource: 'ig', utmMedium: 'social' })).toBe('인스타·페이스북');
  });

  it('모르는 utm_source 는 적힌 이름 그대로 쓴다', () => {
    expect(classifyChannel({ utmSource: 'Newsletter' })).toBe('newsletter');
    expect(classifyChannel({ utmSource: 'blogA', utmMedium: 'cpc' })).toBe('bloga 광고');
  });

  it('표시가 없으면 들어온 사이트로, 그것도 없으면 직접 방문으로 본다', () => {
    expect(classifyChannel({ referrer: 'https://www.google.com/search?q=x' })).toBe('구글');
    expect(classifyChannel({ referrer: 'https://m.search.naver.com/' })).toBe('네이버');
    expect(classifyChannel({ referrer: 'https://l.instagram.com/' })).toBe('인스타·페이스북');
    expect(classifyChannel({ referrer: 'https://sarang.everychurch.co.kr/' })).toBe('온교회 교회 홈페이지');
    expect(classifyChannel({ referrer: 'https://everychurch.co.kr/login' })).toBe('직접 방문·알 수 없음');
    expect(classifyChannel({ referrer: 'https://example.org/a' })).toBe('example.org');
    expect(classifyChannel({ referrer: '이상한 값' })).toBe('직접 방문·알 수 없음');
    expect(classifyChannel({})).toBe('직접 방문·알 수 없음');
  });

  it('도메인 이름이 비슷하기만 한 사이트는 따로 본다', () => {
    expect(classifyChannel({ referrer: 'https://notgoogle.example/' })).toBe('notgoogle.example');
  });
});

describe('describeEnvironment — 접속 환경', () => {
  it('앱 안에서 열린 화면을 먼저 구분한다', () => {
    expect(describeEnvironment('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile Instagram 300.0')).toBe('인스타그램 앱');
    expect(describeEnvironment('Mozilla/5.0 (Linux; Android 15) Mobile [FBAN/FB4A;FBAV/400]')).toBe('페이스북 앱');
    expect(describeEnvironment('Mozilla/5.0 (iPhone) Mobile KAKAOTALK 11.0')).toBe('카카오톡 앱');
    expect(describeEnvironment('Mozilla/5.0 (Linux; Android 15) Mobile NAVER(inapp; search; 2000)')).toBe('네이버 앱');
  });

  it('나머지는 모바일·태블릿·PC 로 나눈다', () => {
    expect(describeEnvironment('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile Safari/604.1')).toBe('모바일 브라우저');
    expect(describeEnvironment('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0')).toBe('PC');
  });
});

describe('normalizeTrack — 공개 API 로 들어온 값 거르기', () => {
  it('방문 ID 형식이 틀리면 버린다', () => {
    expect(normalizeTrack({ visitId: 'abc' })).toBeNull();
    expect(normalizeTrack(null)).toBeNull();
  });

  it('랜딩이 바뀌어도 되도록 섹션 이름은 정해 두지 않고, 이벤트 종류만 제한한다', () => {
    const track = normalizeTrack({
      visitId: ID.toUpperCase(),
      seconds: 12.6,
      loadMs: 1834.2,
      visitCount: 2,
      landing: { version: 'abc123', headline: ' 새   제목 ', sections: [{ key: '새섹션', label: '처음 보는 섹션' }, { label: '키 없음' }] },
      events: [
        { name: 'section_view', key: '새섹션', label: '처음 보는 섹션', pos: 3, seconds: 7 },
        { name: 'hack', key: 'x' },
        { name: 'click_signup', key: '' },
      ],
    });
    expect(track).toEqual({
      visitId: ID,
      seconds: 13,
      loadMs: 1834,
      visitCount: 2,
      source: { utmSource: null, utmMedium: null, utmCampaign: null, utmContent: null, clickId: null, referrer: null },
      landing: { version: 'abc123', headline: '새 제목', sections: [{ key: '새섹션', label: '처음 보는 섹션' }] },
      signupForm: null,
      events: [{ name: 'section_view', key: '새섹션', label: '처음 보는 섹션', section: null, pos: 3, seconds: 7 }],
    });
  });

  it('합친 랜딩 버전으로 들어온 기록은 남긴 버전으로 바꾼다', () => {
    const version = (v: string) => normalizeTrack({ visitId: ID, landing: { version: v, headline: '제목' } })?.landing?.version;
    expect(version('ff4590')).toBe('o0m72c');
    expect(version('o0m72c')).toBe('o0m72c');
    expect(version('constructor')).toBe('constructor');
  });

  it('가입 화면에 들어온 경로와 머문 시간을 받는다', () => {
    const track = normalizeTrack({
      visitId: ID,
      events: [{ name: 'signup_visit', key: 'click:hero:무료로 시작하기', label: '무료로 시작하기', section: '첫 화면', seconds: 4 }],
    });
    expect(track?.events).toEqual([
      { name: 'signup_visit', key: 'click:hero:무료로 시작하기', label: '무료로 시작하기', section: '첫 화면', pos: 0, seconds: 4 },
    ]);
  });

  it('가입 화면 버전은 랜딩 버전과 따로 받고, 형식이 틀리면 버린다', () => {
    const form = (signupForm: unknown) => normalizeTrack({ visitId: ID, signupForm })?.signupForm;
    expect(form({ version: 'av6hxb', label: ' 교회 이름  →  인증 ' })).toEqual({ version: 'av6hxb', label: '교회 이름 → 인증' });
    expect(form({ version: 'av6hxb' })).toEqual({ version: 'av6hxb', label: 'av6hxb' });
    expect(form({ version: 'AV6HXB!' })).toBeNull();
    expect(form('av6hxb')).toBeNull();
    expect(form(undefined)).toBeNull();
  });

  it('너무 긴 글자·너무 많은 이벤트·이상한 숫자는 잘라 낸다', () => {
    const track = normalizeTrack({
      visitId: ID,
      seconds: 999999,
      loadMs: -1,
      visitCount: 0,
      landing: { version: '<script>' },
      events: Array.from({ length: 80 }, (_, i) => ({ name: 'click_other', key: `${i}`.padEnd(300, 'x'), pos: -5 })),
    });
    expect(track?.seconds).toBe(3600);
    expect(track?.loadMs).toBeNull();
    expect(track?.visitCount).toBe(1);
    expect(track?.landing).toBeNull();
    expect(track?.events).toHaveLength(30);
    expect(track?.events[0].key).toHaveLength(120);
    expect(track?.events[0].pos).toBe(0);
  });
});

describe('isValidDateRange — 조회 기간', () => {
  it('실제 날짜이고 시작일이 종료일보다 늦지 않으며 180일 이내여야 한다', () => {
    expect(isValidDateRange('2026-11-01', '2026-11-30')).toBe(true);
    expect(isValidDateRange('2026-11-30', '2026-11-30')).toBe(true);
    expect(isValidDateRange('2026-11-30', '2026-11-01')).toBe(false);
    expect(isValidDateRange('2026-02-30', '2026-03-01')).toBe(false);
    expect(isValidDateRange('2026-01-01', '2026-11-30')).toBe(false);
    expect(isValidDateRange('어제', '오늘')).toBe(false);
  });
});
