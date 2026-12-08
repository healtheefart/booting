import {
  parseBanList,
  joinMembers,
  parseChallengeList,
  parseGroup,
  parseGroupList,
  parseInvitePreview,
  parseMemberRows,
  parseProfileRows,
} from './parsers';

const G1 = '11111111-1111-4111-8111-111111111111';

describe('parsers', () => {
  it('GRP-R2: 그룹 목록 행을 파싱한다', () => {
    expect(parseGroupList([{ id: G1, kind: 'group', name: '우리 가족', created_at: '2026-11-25T00:00:00Z' }])).toEqual([
      { id: G1, kind: 'group', name: '우리 가족', created_at: '2026-11-25T00:00:00Z' },
    ]);
  });

  it('GRP-R24: 1대1 방은 kind direct, 이름 null', () => {
    const row = { id: G1, kind: 'direct', name: null, created_at: '2026-11-25T00:00:00Z' };
    expect(parseGroup(row)).toEqual(row);
    expect(() => parseGroup({ ...row, kind: 'other' })).toThrow();
  });

  it('GRP-R2: 모양이 틀린 그룹 행은 던진다', () => {
    expect(() => parseGroupList([{ id: 1 }])).toThrow();
    expect(() => parseGroupList(null)).toThrow();
    expect(() => parseGroup({ id: 1 })).toThrow();
  });

  it('GRP-R6: 초대 미리보기는 행이 없으면 null(없는 코드)', () => {
    expect(parseInvitePreview([])).toBeNull();
    expect(parseInvitePreview([{ group_id: G1, name: '가족', member_count: 3, expired: false }])).toEqual({
      group_id: G1,
      name: '가족',
      member_count: 3,
      expired: false,
    });
  });

  it('GRP-R6: 초대 미리보기 모양이 틀리면 던진다', () => {
    expect(() => parseInvitePreview([{ group_id: G1, name: '가족' }])).toThrow();
  });

  it('GRP-R9: 멤버 행과 프로필 행을 합친다(나간 멤버 포함)', () => {
    const members = parseMemberRows([
      { user_id: 'a', role: 'owner', joined_at: '2026-11-01T00:00:00Z', left_at: null },
      { user_id: 'b', role: 'member', joined_at: '2026-11-02T00:00:00Z', left_at: '2026-11-03T00:00:00Z' },
    ]);
    const profiles = parseProfileRows([{ id: 'a', nickname: '엄마', avatar_url: null }]);
    expect(joinMembers(members, profiles)).toEqual([
      { user_id: 'a', role: 'owner', nickname: '엄마', avatar_url: null, left_at: null },
      { user_id: 'b', role: 'member', nickname: null, avatar_url: null, left_at: '2026-11-03T00:00:00Z' },
    ]);
  });

  it('GRP-R9: 역할이 owner·member가 아니면 던진다', () => {
    expect(() => parseMemberRows([{ user_id: 'a', role: 'admin', joined_at: 'x', left_at: null }])).toThrow();
  });

  it('GRP-R3: 챌린지 목록 행을 파싱한다', () => {
    const row = {
      id: G1,
      title: '아침 운동',
      icon: null,
      type: 'proof',
      start_date: '2026-11-01',
      end_date: '2026-11-30',
    };
    expect(parseChallengeList([row])).toEqual([row]);
    expect(() => parseChallengeList([{ ...row, type: 'other' }])).toThrow();
  });

  it('GRP-R20: 내보낸 멤버 목록 행을 파싱한다', () => {
    const row = { user_id: 'a', nickname: '철수', avatar_url: null, banned_at: '2026-11-27T00:00:00Z' };
    expect(parseBanList([row])).toEqual([row]);
    expect(() => parseBanList([{ ...row, nickname: null }])).toThrow();
  });
});
