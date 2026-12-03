import { adminEmailsOf, canSignIn, HOLY365_ROLE, isRole, roleOnSignIn } from '@/holy365/user/domain/service/holy365-role';

describe('canSignIn — 승인된 사람만 로그인', () => {
  it('user · admin 은 된다', () => {
    expect(canSignIn('user')).toBe(true);
    expect(canSignIn('admin')).toBe(true);
  });

  it('pending · 모르는 값 · 없음은 안 된다', () => {
    expect(canSignIn('pending')).toBe(false);
    expect(canSignIn('owner')).toBe(false);
    expect(canSignIn(undefined)).toBe(false);
    expect(canSignIn(null)).toBe(false);
  });
});

describe('isRole', () => {
  it('세 값만 받는다', () => {
    expect(isRole('pending')).toBe(true);
    expect(isRole('user')).toBe(true);
    expect(isRole('admin')).toBe(true);
    expect(isRole('ADMIN')).toBe(false);
    expect(isRole(1)).toBe(false);
  });
});

describe('adminEmailsOf — HOLY365_ADMIN_EMAILS', () => {
  it('쉼표로 나누고 공백을 걷고 소문자로', () => {
    expect(adminEmailsOf(' Joel@Example.com, b@c.co ,,')).toEqual(['joel@example.com', 'b@c.co']);
  });

  it('없으면 빈 목록', () => {
    expect(adminEmailsOf(undefined)).toEqual([]);
    expect(adminEmailsOf('')).toEqual([]);
  });
});

describe('roleOnSignIn — 로그인할 때의 역할', () => {
  const admins = ['joel@example.com'];

  it('관리자 이메일이면 admin 으로 올린다', () => {
    expect(roleOnSignIn('pending', 'joel@example.com', admins)).toBe('admin');
    expect(roleOnSignIn('user', 'JOEL@example.com', admins)).toBe('admin');
  });

  it('관리자 이메일이 아니면 그대로', () => {
    expect(roleOnSignIn('pending', 'x@example.com', admins)).toBe('pending');
    expect(roleOnSignIn('user', null, admins)).toBe('user');
    expect(roleOnSignIn('admin', 'x@example.com', admins)).toBe('admin');
  });

  it('모르는 값은 pending 으로 본다', () => {
    expect(roleOnSignIn('weird', null, admins)).toBe(HOLY365_ROLE.PENDING);
  });
});
