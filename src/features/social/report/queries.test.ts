import type { SupabaseClient } from '@supabase/supabase-js';

import { reportContent } from './queries';

function fakeClient(error: unknown) {
  const calls: unknown[] = [];
  const client = {
    rpc: async (n: string, a: unknown) => {
      calls.push([n, a]);
      return { data: null, error };
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe('report queries', () => {
  it('SOC-R5: report_content에 대상·사유·사유 글을 넘기고 오류는 던진다', async () => {
    const ok = fakeClient(null);
    await reportContent(ok.client, { type: 'message', id: 'm1' }, { reason: 'other', detail: '광고' });
    expect(ok.calls).toEqual([
      ['report_content', { p_target_type: 'message', p_target_id: 'm1', p_reason: 'other', p_detail: '광고' }],
    ]);
    const bad = fakeClient({ message: 'not_member' });
    await expect(
      reportContent(bad.client, { type: 'user', id: 'u1' }, { reason: 'spam', detail: null }),
    ).rejects.toEqual({ message: 'not_member' });
  });
});
