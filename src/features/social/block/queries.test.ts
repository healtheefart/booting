import type { SupabaseClient } from '@supabase/supabase-js';

import { blockChangedFilter, blockUser, fetchMyBlocks, unblockUser } from './queries';
import { blockKeys } from './queryKeys';

type Result = { data: unknown; error: unknown };
function fakeClient(results: Record<string, Result>) {
  const calls: unknown[] = [];
  const client = {
    rpc: async (n: string, a: unknown) => {
      calls.push([n, a]);
      return results[n] as Result;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe('block queries', () => {
  it('SOC-R6: my_blocks를 내 차단 목록으로 바꾼다', async () => {
    const { client, calls } = fakeClient({
      my_blocks: {
        data: [{ user_id: 'u2', nickname: '민수', avatar_url: null, blocked_at: '2026-12-01T00:00:00Z' }],
        error: null,
      },
    });
    await expect(fetchMyBlocks(client)).resolves.toEqual([
      { userId: 'u2', nickname: '민수', avatarUrl: null, blockedAt: '2026-12-01T00:00:00Z' },
    ]);
    expect(calls).toEqual([['my_blocks', undefined]]);
    const bad = fakeClient({ my_blocks: { data: null, error: { message: 'x' } } });
    await expect(fetchMyBlocks(bad.client)).rejects.toEqual({ message: 'x' });
  });

  it('SOC-R6: block_user·unblock_user를 부르고 실패는 던진다', async () => {
    const ok = fakeClient({ block_user: { data: null, error: null }, unblock_user: { data: null, error: null } });
    await blockUser(ok.client, 'u2');
    await unblockUser(ok.client, 'u2');
    expect(ok.calls).toEqual([
      ['block_user', { p_user_id: 'u2' }],
      ['unblock_user', { p_user_id: 'u2' }],
    ]);
    const bad = fakeClient({ block_user: { data: null, error: { message: 'not_member' } } });
    await expect(blockUser(bad.client, 'u2')).rejects.toEqual({ message: 'not_member' });
  });

  it('SOC-R6: 차단·해제 뒤에는 keep 접두어를 뺀 모든 쿼리를 다시 읽는다', () => {
    const filter = blockChangedFilter([['chat', 'messages']]);
    expect(filter({ queryKey: ['chat', 'messages', 'g1'] })).toBe(false);
    expect(filter({ queryKey: ['chat', 'unread'] })).toBe(true);
    expect(filter({ queryKey: blockKeys.mine })).toBe(true);
    expect(filter({ queryKey: ['reel', 'day', 'c', 'u', 'd'] })).toBe(true);
  });
});
