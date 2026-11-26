import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchDayClips, fetchMonth, fetchRecordsPage, RECORDS_PAGE_SIZE } from './queries';

const record = (id: string, thumb: string | null) => ({
  record_id: id,
  challenge_id: 'c1',
  group_id: 'g1',
  group_name: '가족',
  title: '운동',
  custom_title: null,
  icon: null,
  captured_at: `2026-11-25T0${id.slice(1)}:00:00Z`,
  day_key: '2026-11-25',
  values: {},
  fields: [],
  thumb_path: thumb,
});

function fake(rpcResult: { data: unknown; error: { message: string } | null }) {
  const rpcCalls: [string, unknown][] = [];
  const signCalls: string[][] = [];
  const client = {
    rpc: async (name: string, args: unknown) => {
      rpcCalls.push([name, args]);
      return rpcResult;
    },
    storage: {
      from: (bucket: string) => ({
        createSignedUrls: async (paths: string[]) => {
          signCalls.push([bucket, ...paths]);
          return { data: paths.map((p) => ({ path: p, signedUrl: `https://s/${p}` })), error: null };
        },
      }),
    },
  };
  return { client: client as unknown as SupabaseClient, rpcCalls, signCalls };
}

describe('my-records queries', () => {
  it('MY-R3: 달의 첫날로 my_records_by_month를 부른다', async () => {
    const row = { day_key: '2026-11-25', challenge_id: 'c1', icon: null, record_count: 1 };
    const { client, rpcCalls } = fake({ data: [row], error: null });
    await expect(fetchMonth(client, '2026-11')).resolves.toEqual([row]);
    expect(rpcCalls).toEqual([['my_records_by_month', { p_month: '2026-11-01' }]]);
  });

  it('MY-R3: 서버 오류는 던진다', async () => {
    const { client } = fake({ data: null, error: { message: 'boom' } });
    await expect(fetchMonth(client, '2026-11')).rejects.toThrow('boom');
    await expect(fetchRecordsPage(client, null)).rejects.toThrow('boom');
    await expect(fetchDayClips(client, '2026-11-25')).rejects.toThrow('boom');
  });

  it('MY-R2: 첫 페이지는 커서 null로 부르고, 썸네일은 RPC 결과의 thumb_path만 서명한다', async () => {
    const { client, rpcCalls, signCalls } = fake({ data: [record('r1', 'u/r1.jpg'), record('r2', null)], error: null });
    const page = await fetchRecordsPage(client, null);
    expect(rpcCalls).toEqual([
      ['my_records_page', { p_cursor_captured_at: null, p_cursor_id: null, p_limit: RECORDS_PAGE_SIZE }],
    ]);
    expect(signCalls).toEqual([['records', 'u/r1.jpg']]);
    expect(page.urls).toEqual({ 'u/r1.jpg': 'https://s/u/r1.jpg' });
    expect(page.nextCursor).toBeNull(); // 한 페이지보다 적게 왔으니 끝
  });

  it('MY-R2: 한 페이지가 가득 차면 마지막 행의 (captured_at, record_id)가 다음 커서다', async () => {
    const rows = Array.from({ length: 3 }, (_, i) => record(`r${i + 1}`, null));
    const { client, rpcCalls } = fake({ data: rows, error: null });
    const page = await fetchRecordsPage(client, { capturedAt: 'T0', id: 'x' }, 3);
    expect(rpcCalls[0]?.[1]).toEqual({ p_cursor_captured_at: 'T0', p_cursor_id: 'x', p_limit: 3 });
    expect(page.nextCursor).toEqual({ capturedAt: rows[2]?.captured_at, id: 'r3' });
  });

  it('MY-R4: 날짜 상세는 my_day_clips를 부르고 썸네일을 서명한다', async () => {
    const clip = {
      ...record('r1', 'u/r1.jpg'),
      day_key: undefined,
      thumb_path: 'u/r1.jpg',
      video_path: 'u/r1.mp4',
      duration_ms: 3000,
      video_expired: false,
    };
    const { client, rpcCalls } = fake({ data: [clip], error: null });
    const res = await fetchDayClips(client, '2026-11-25');
    expect(rpcCalls).toEqual([['my_day_clips', { p_day: '2026-11-25' }]]);
    expect(res.rows).toHaveLength(1);
    expect(res.urls).toEqual({ 'u/r1.jpg': 'https://s/u/r1.jpg' });
  });
});
