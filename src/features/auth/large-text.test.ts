import { textScale } from './large-text';
import { authKeys } from './queryKeys';

describe('textScale', () => {
  it('AUTH-R6: 큰 글씨 모드를 켜면 글자를 키운다(기본은 1배)', () => {
    expect(textScale(false)).toBe(1);
    expect(textScale(true)).toBeGreaterThan(1);
    expect(textScale(null)).toBe(1);
    expect(textScale(undefined)).toBe(1);
  });
});

describe('authKeys', () => {
  it('프로필 쿼리 키는 사용자별로 다르다', () => {
    expect(authKeys.profile('u1')).toEqual(['auth', 'profile', 'u1']);
    expect(authKeys.profile('u1')).not.toEqual(authKeys.profile('u2'));
  });
});
