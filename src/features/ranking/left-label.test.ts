import { markLeftMembers } from './left-label';
import type { RankingEntry } from './types';

// 그룹 기능 모듈(memberDisplayName)을 불러오면 초대 저장소가 AsyncStorage·Supabase를 읽는다
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const entry = (userId: string, nickname: string): RankingEntry => ({
  userId,
  rank: 1,
  days: 0,
  streak: 0,
  rate: null,
  total: null,
  spent: null,
  remaining: null,
  remainingRatio: null,
  overBudget: false,
  nickname,
  avatarPath: null,
});

describe('markLeftMembers', () => {
  it('GRP-R16: 나간·내보낸 참여자 이름 옆에 (나감), 남은 멤버와 멤버 목록에 없는 사람은 그대로', () => {
    const rows = [entry('a', '엄마'), entry('b', '다은'), entry('c', '이모')];
    const out = markLeftMembers(rows, [
      { user_id: 'a', left_at: null },
      { user_id: 'b', left_at: '2026-11-30T00:00:00Z' },
    ]);
    expect(out.map((r) => r.nickname)).toEqual(['엄마', '다은 (나감)', '이모']);
    expect(out.map((r) => r.rank)).toEqual([1, 1, 1]);
    expect(rows[1]?.nickname).toBe('다은'); // 원본은 바꾸지 않는다
  });

  it('GRP-R16: 멤버 목록을 아직 못 읽었으면 그대로', () => {
    const rows = [entry('b', '다은')];
    expect(markLeftMembers(rows, undefined)).toEqual(rows);
  });
});
