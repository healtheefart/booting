import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchMessageSocial } from './queries';

type Result = { data: unknown; error: { message: string } | null };

function fake(results: Record<string, Result[]>) {
  const calls: string[] = [];
  const client = {
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      const chain =
        (op: string) =>
        (...a: unknown[]) => {
          calls.push(`${table}.${op}(${a.map((x) => JSON.stringify(x)).join(',')})`);
          return q;
        };
      for (const op of ['select', 'in', 'is']) q[op] = chain(op);
      q.then = (res: (v: Result) => unknown) =>
        Promise.resolve(results[table]?.shift() ?? { data: [], error: null }).then(res);
      return q;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe('fetchMessageSocial', () => {
  it('SOC-R1: 메시지 id 묶음으로 리액션을 한 번 읽는다(메시지마다 읽지 않는다)', async () => {
    const { client, calls } = fake({
      reactions: [{ data: [{ message_id: 'm1', kind: 'heart', user_id: 'me' }], error: null }],
    });
    const r = await fetchMessageSocial(client, ['m1', 'm2'], 'me');
    expect(calls.filter((c) => c.startsWith('reactions.in'))).toEqual(['reactions.in("message_id",["m1","m2"])']);
    expect(r.reactions.m1?.find((x) => x.kind === 'heart')).toMatchObject({ count: 1, mine: true });
    expect(Object.keys(r.reactions)).toEqual(['m1', 'm2']);
  });
  it('SOC-R1: id가 100개를 넘으면 100개씩 나눠 읽는다', async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `m${i}`);
    const { client, calls } = fake({});
    await fetchMessageSocial(client, ids, 'me');
    expect(calls.filter((c) => c.startsWith('reactions.in'))).toHaveLength(2);
  });
  it('SOC-R1: id가 없으면 읽지 않는다', async () => {
    const { client, calls } = fake({});
    expect(await fetchMessageSocial(client, [], 'me')).toEqual({ reactions: {} });
    expect(calls).toEqual([]);
  });
  it('SOC-R1: 읽기 오류는 던진다', async () => {
    const a = fake({ reactions: [{ data: null, error: { message: 'e1' } }] });
    await expect(fetchMessageSocial(a.client, ['m1'], 'me')).rejects.toThrow('e1');
  });
});
