import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchReel, resignPath } from './queries';

type Result = { data: unknown; error: { message: string } | null };
const clip = (id: string, expired = false) => ({
  record_id: id,
  video_path: expired ? null : `g/c/${id}.mp4`,
  thumb_path: null,
  duration_ms: 3000,
  captured_at: '2026-11-25T01:00:00Z',
  values: {},
  video_expired: expired,
});

function fake(opts: { reel?: Result; fields?: Result; sign?: Result }) {
  const calls: string[] = [];
  const signCalls: { paths: string[]; ttl: number }[] = [];
  const client = {
    rpc: async (name: string, args: unknown) => {
      calls.push(`rpc.${name}(${JSON.stringify(args)})`);
      return opts.reel ?? { data: [], error: null };
    },
    from: (t: string) => {
      calls.push(`from.${t}`);
      const p: Record<string, unknown> = {};
      p.select = () => p;
      p.eq = () => p;
      p.order = async () => opts.fields ?? { data: [], error: null };
      return p;
    },
    storage: {
      from: (bucket: string) => ({
        createSignedUrls: async (paths: string[], ttl: number) => {
          calls.push(`storage.${bucket}`);
          signCalls.push({ paths, ttl });
          return opts.sign ?? { data: paths.map((p) => ({ path: p, signedUrl: `https://u/${p}` })), error: null };
        },
      }),
    },
  };
  return { client: client as unknown as SupabaseClient, calls, signCalls };
}

describe('fetchReel', () => {
  it('REEL-R1: day_reel을 (챌린지, 사용자, day_key)로 부른다', async () => {
    const { client, calls } = fake({ reel: { data: [clip('a')], error: null } });
    await fetchReel(client, 'c1', 'u1', '2026-11-25');
    expect(calls).toContain('rpc.day_reel({"p_challenge_id":"c1","p_user_id":"u1","p_day_key":"2026-11-25"})');
  });

  it('REEL-R13: 만료되지 않은 클립의 서명 URL을 3600초로 한 번에 받는다', async () => {
    const { client, signCalls } = fake({ reel: { data: [clip('a'), clip('b', true), clip('c')], error: null } });
    const r = await fetchReel(client, 'c1', 'u1', '2026-11-25');
    expect(signCalls).toEqual([{ paths: ['g/c/a.mp4', 'g/c/c.mp4'], ttl: 3600 }]);
    expect(r.urls['g/c/a.mp4']).toBe('https://u/g/c/a.mp4');
    expect(r.clips).toHaveLength(3);
  });

  it('REEL-R11: 전부 만료면 서명 URL을 요청하지 않는다', async () => {
    const { client, signCalls } = fake({ reel: { data: [clip('a', true)], error: null } });
    const r = await fetchReel(client, 'c1', 'u1', '2026-11-25');
    expect(signCalls).toEqual([]);
    expect(r.urls).toEqual({});
  });

  it('REEL-R4: 입력 항목을 함께 읽는다', async () => {
    const field = { key: 'k', label: 'L', kind: 'text', unit: null, options: null, required: false, sort_order: 0 };
    const { client } = fake({ reel: { data: [clip('a')], error: null }, fields: { data: [field], error: null } });
    expect((await fetchReel(client, 'c1', 'u1', '2026-11-25')).fields).toEqual([field]);
  });

  it('REEL-R2: 서버 오류는 던진다', async () => {
    const bad = { data: null, error: { message: 'x' } };
    await expect(fetchReel(fake({ reel: bad }).client, 'c', 'u', '2026-11-25')).rejects.toThrow();
    await expect(
      fetchReel(fake({ reel: { data: [], error: null }, fields: bad }).client, 'c', 'u', '2026-11-25'),
    ).rejects.toThrow();
  });

  it('REEL-R13: 서명 URL을 못 받으면 던져서(빈 URL 캐시 없이) 다시 시도하게 한다', async () => {
    const sign = { data: null, error: { message: 'x' } };
    await expect(
      fetchReel(fake({ reel: { data: [clip('a')], error: null }, sign }).client, 'c', 'u', '2026-11-25'),
    ).rejects.toThrow();
  });
});

describe('resignPath', () => {
  it('REEL-R13: 한 클립의 URL을 3600초로 다시 받는다', async () => {
    const { client, signCalls } = fake({});
    await expect(resignPath(client, 'g/c/a.mp4')).resolves.toBe('https://u/g/c/a.mp4');
    expect(signCalls).toEqual([{ paths: ['g/c/a.mp4'], ttl: 3600 }]);
  });

  it('REEL-R13: 못 받으면 null', async () => {
    const { client } = fake({ sign: { data: null, error: { message: 'x' } } });
    await expect(resignPath(client, 'p')).resolves.toBeNull();
  });
});
