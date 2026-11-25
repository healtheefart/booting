import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchMyCards } from './queries';
import { cardRow } from './test-row';

function client(result: { data: unknown; error: { message: string } | null }) {
  const calls: string[] = [];
  const c = {
    rpc: async (name: string) => {
      calls.push(name);
      return result;
    },
  };
  return { c: c as unknown as SupabaseClient, calls };
}

describe('fetchMyCards', () => {
  it('CTAB-R2: my_challenge_cards RPC를 부르고 파싱해 돌려준다', async () => {
    const { c, calls } = client({ data: [cardRow()], error: null });
    await expect(fetchMyCards(c)).resolves.toEqual([cardRow()]);
    expect(calls).toEqual(['my_challenge_cards']);
  });

  it('CTAB-R2: 서버 오류는 던진다', async () => {
    const { c } = client({ data: null, error: { message: 'boom' } });
    await expect(fetchMyCards(c)).rejects.toThrow();
  });
});
