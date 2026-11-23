import { memberDisplayName } from './member-label';

describe('memberDisplayName', () => {
  it('GRP-R16: 현재 멤버는 닉네임 그대로', () => {
    expect(memberDisplayName({ nickname: '엄마', left_at: null })).toBe('엄마');
  });

  it('GRP-R16: 나간 멤버는 이름 옆에 (나감)', () => {
    expect(memberDisplayName({ nickname: '엄마', left_at: '2026-11-23T00:00:00Z' })).toBe('엄마 (나감)');
  });

  it('GRP-R16: 닉네임을 알 수 없으면 대체 이름', () => {
    expect(memberDisplayName({ nickname: null, left_at: null })).toBe('알 수 없는 사용자');
    expect(memberDisplayName({ nickname: null, left_at: '2026-11-23T00:00:00Z' })).toBe('알 수 없는 사용자 (나감)');
  });
});
