import { shouldResetOnUserChange } from './user-change';

describe('shouldResetOnUserChange', () => {
  it('AUTH-R9: 처음 세션을 알게 된 때는 비우지 않는다', () => {
    expect(shouldResetOnUserChange(undefined, 'u1')).toBe(false);
    expect(shouldResetOnUserChange(undefined, null)).toBe(false);
  });

  it('AUTH-R9: 로그아웃 버튼 없이 세션이 끝나면(토큰 만료 등) 이전 사용자의 캐시를 비운다', () => {
    expect(shouldResetOnUserChange('u1', null)).toBe(true);
  });

  it('AUTH-R9: 다른 사용자로 바뀌면 비운다', () => {
    expect(shouldResetOnUserChange('u1', 'u2')).toBe(true);
  });

  it('AUTH-R9: 같은 사용자이거나 로그인 전에서 로그인하면 비우지 않는다(로그인 전 받아 둔 초대 코드 유지)', () => {
    expect(shouldResetOnUserChange('u1', 'u1')).toBe(false);
    expect(shouldResetOnUserChange(null, 'u1')).toBe(false);
    expect(shouldResetOnUserChange(null, null)).toBe(false);
  });
});
