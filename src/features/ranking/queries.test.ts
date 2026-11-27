import type { SupabaseClient } from '@supabase/supabase-js';

import { recordDeletedKeys } from '@/src/features/records';

import { fetchRanking, parseRankingRows } from './queries';
import { rankingKey } from './queryKeys';

// records index는 카메라 같은 네이티브 모듈을 끌어오므로 키 함수가 있는 파일만 실제로 쓴다.
jest.mock('@/src/features/records', () => jest.requireActual('@/src/features/records/invalidate'));

type Result = { data: unknown; error: { message: string } | null };

const raw = (p: Record<string, unknown> = {}) => ({
  user_id: 'u1',
  rank: 1,
  days: 2,
  streak: 1,
  rate: '0.2',
  total: null,
  spent: null,
  remaining: null,
  remaining_ratio: null,
  over_budget: false,
  ...p,
});

function client(rpc: Result, profiles: Result) {
  const calls: unknown[] = [];
  const c = {
    rpc: async (name: string, args: unknown) => {
      calls.push([name, args]);
      return rpc;
    },
    from: (t: string) => ({
      select: () => ({
        in: async (col: string, ids: string[]) => {
          calls.push([t, col, ids]);
          return profiles;
        },
      }),
    }),
  };
  return { c: c as unknown as SupabaseClient, calls };
}

describe('parseRankingRows', () => {
  it('RANK-R8: numeric 문자열을 숫자로 바꾸고 over_budget null은 false', () => {
    const [r] = parseRankingRows([raw({ over_budget: null, total: '32.5' })]);
    expect(r).toMatchObject({ userId: 'u1', rate: 0.2, total: 32.5, overBudget: false });
  });
});

describe('fetchRanking', () => {
  it('RANK-R2: RPC와 프로필을 합친다', async () => {
    const { c, calls } = client(
      { data: [raw(), raw({ user_id: 'u2', rank: 2 })], error: null },
      { data: [{ id: 'u1', nickname: '엄마', avatar_url: 'a.jpg' }], error: null },
    );
    const rows = await fetchRanking(c, 'c1');
    expect(calls[0]).toEqual(['challenge_ranking', { p_challenge_id: 'c1' }]);
    expect(rows[0]).toMatchObject({ nickname: '엄마', avatarPath: 'a.jpg' });
    expect(rows[1]).toMatchObject({ nickname: '이름을 알 수 없어요', avatarPath: null });
  });
  it('RANK-R5: 0행이면 프로필을 읽지 않고 빈 배열', async () => {
    const { c, calls } = client({ data: [], error: null }, { data: [], error: null });
    await expect(fetchRanking(c, 'c1')).resolves.toEqual([]);
    expect(calls).toHaveLength(1);
  });
  it('RANK-R5: RPC 오류는 던진다', async () => {
    const { c } = client({ data: null, error: { message: 'boom' } }, { data: [], error: null });
    await expect(fetchRanking(c, 'c1')).rejects.toThrow('boom');
  });
  it('RANK-R5: 프로필 오류는 던진다', async () => {
    const { c } = client({ data: [raw()], error: null }, { data: null, error: { message: 'nope' } });
    await expect(fetchRanking(c, 'c1')).rejects.toThrow('nope');
  });
});

describe('rankingKey', () => {
  it('RANK-R6: recordDeletedKeys에 rankingKey 포함', () => {
    expect(recordDeletedKeys('c1')).toContainEqual([...rankingKey('c1')]);
  });
});
