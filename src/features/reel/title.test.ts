import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchReelTitle } from './title';

type Result = { data: unknown; error: { message: string } | null };

function fake(r: { challenge?: Result; mine?: Result; rpc?: Result }) {
  const calls: string[] = [];
  const client = {
    rpc: async (name: string, args: unknown) => {
      calls.push(`rpc.${name}(${JSON.stringify(args)})`);
      return r.rpc ?? { data: [], error: null };
    },
    from: (t: string) => {
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = (c: string, v: string) => {
        calls.push(`${t}.eq(${c},${v})`);
        return q;
      };
      q.maybeSingle = async () => (t === 'challenges' ? r.challenge : r.mine) ?? { data: null, error: null };
      return q;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe('fetchReelTitle', () => {
  it('REEL-R6: 챌린지 기본 제목과 보는 사람의 내 제목을 함께 돌려준다', async () => {
    const { client, calls } = fake({
      challenge: { data: { title: '기본' }, error: null },
      mine: { data: { custom_title: '내 제목' }, error: null },
    });
    expect(await fetchReelTitle(client, 'c1', 'u1', '2026-11-25', 'me')).toEqual({
      title: '기본',
      custom_title: '내 제목',
    });
    expect(calls).toContain('challenge_participants.eq(user_id,me)');
  });
  it('REEL-R6: 내 제목이 없으면 null', async () => {
    const { client } = fake({ challenge: { data: { title: '기본' }, error: null } });
    expect(await fetchReelTitle(client, 'c1', 'u1', '2026-11-25', 'me')).toEqual({ title: '기본', custom_title: null });
  });
  it('REEL-R6: 챌린지를 읽을 수 없는 내 영상(나간 그룹)은 my_day_clips 행의 제목을 쓴다', async () => {
    const { client, calls } = fake({
      rpc: {
        data: [
          { challenge_id: 'other', title: 'x', custom_title: null },
          { challenge_id: 'c1', title: '기본', custom_title: '내 제목' },
        ],
        error: null,
      },
    });
    expect(await fetchReelTitle(client, 'c1', 'me', '2026-11-25', 'me')).toEqual({
      title: '기본',
      custom_title: '내 제목',
    });
    expect(calls).toContain('rpc.my_day_clips({"p_day":"2026-11-25"})');
  });
  it('REEL-R6: 남의 영상은 제목을 못 읽으면 null(대체 제목 사용)', async () => {
    const { client, calls } = fake({});
    expect(await fetchReelTitle(client, 'c1', 'u1', '2026-11-25', 'me')).toBeNull();
    expect(calls.some((c) => c.startsWith('rpc.'))).toBe(false);
  });
  it('REEL-R6: 조회 오류는 null로 두고 던지지 않는다(제목 때문에 저장을 막지 않는다)', async () => {
    const { client } = fake({ challenge: { data: null, error: { message: 'x' } } });
    expect(await fetchReelTitle(client, 'c1', 'u1', '2026-11-25', 'me')).toBeNull();
  });
});
