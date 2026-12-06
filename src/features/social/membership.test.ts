import { isCurrentMember } from './membership';

describe('isCurrentMember', () => {
  it('SOC-R4: left_at이 없는 행만 현재 멤버', () => {
    expect(isCurrentMember({ left_at: null })).toBe(true);
    expect(isCurrentMember({ left_at: '2026-11-20T00:00:00Z' })).toBe(false);
  });
  it('SOC-R4: 행을 읽지 못하면(RLS) 멤버가 아니다', () => {
    expect(isCurrentMember(null)).toBe(false);
  });
});
