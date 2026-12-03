import { Holy365LoginThrottle, normalizeLoginId } from '@/holy365/auth/domain/service/holy365-password-login';

describe('normalizeLoginId', () => {
  it('앞뒤 공백을 걷고 소문자로', () => {
    expect(normalizeLoginId('  Holy365 ')).toBe('holy365');
  });

  it('비었거나 30자를 넘으면 null', () => {
    expect(normalizeLoginId('   ')).toBeNull();
    expect(normalizeLoginId('a'.repeat(31))).toBeNull();
    expect(normalizeLoginId(undefined)).toBeNull();
  });
});

describe('Holy365LoginThrottle — 같은 아이디로 5번 틀리면 15분 잠금', () => {
  const MIN = 60 * 1000;

  it('4번까지 틀려도 잠기지 않는다', () => {
    const throttle = new Holy365LoginThrottle();
    for (let i = 0; i < 4; i++) throttle.fail('holy365', 0);
    expect(throttle.isLocked('holy365', 0)).toBe(false);
  });

  it('5번 틀리면 15분 동안 잠기고, 15분이 지나면 풀린다', () => {
    const throttle = new Holy365LoginThrottle();
    for (let i = 0; i < 5; i++) throttle.fail('holy365', 0);
    expect(throttle.isLocked('holy365', 14 * MIN)).toBe(true);
    expect(throttle.isLocked('holy365', 15 * MIN)).toBe(false);
  });

  it('잠금이 풀린 뒤에는 다시 5번까지 시도할 수 있다', () => {
    const throttle = new Holy365LoginThrottle();
    for (let i = 0; i < 5; i++) throttle.fail('holy365', 0);
    throttle.fail('holy365', 16 * MIN);
    expect(throttle.isLocked('holy365', 16 * MIN)).toBe(false);
  });

  it('성공하면 실패 횟수를 지운다', () => {
    const throttle = new Holy365LoginThrottle();
    for (let i = 0; i < 4; i++) throttle.fail('holy365', 0);
    throttle.succeed('holy365');
    throttle.fail('holy365', 0);
    expect(throttle.isLocked('holy365', 0)).toBe(false);
  });

  it('아이디마다 따로 센다', () => {
    const throttle = new Holy365LoginThrottle();
    for (let i = 0; i < 5; i++) throttle.fail('a', 0);
    expect(throttle.isLocked('b', 0)).toBe(false);
  });
});
