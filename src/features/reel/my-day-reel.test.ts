import type { SupabaseClient } from '@supabase/supabase-js';

import { isOwnReel, myReelFromDayClips } from './my-day-reel';
import { fetchReel } from './queries';

const row = (id: string, challengeId: string, over: Record<string, unknown> = {}) => ({
  record_id: id,
  challenge_id: challengeId,
  group_id: 'g1',
  group_name: '나간 그룹',
  title: '걷기',
  custom_title: null,
  icon: null,
  captured_at: '2026-11-25T01:00:00Z',
  values: { amount: 4500 },
  fields: [
    { key: 'memo', label: '메모', kind: 'text', unit: null, sort_order: 2 },
    { key: 'amount', label: '금액', kind: 'number', unit: '원', sort_order: 1 },
  ],
  video_path: `u/${id}.mp4`,
  thumb_path: `u/${id}.jpg`,
  duration_ms: 3000,
  video_expired: false,
  ...over,
});

describe('my-day-reel', () => {
  it('MY-R4: 내 하루 영상인지는 보는 사람과 영상 주인이 같을 때만(로그인 전이면 아니다)', () => {
    expect(isOwnReel('u1', 'u1')).toBe(true);
    expect(isOwnReel('u1', 'u2')).toBe(false);
    expect(isOwnReel(null, 'u1')).toBe(false);
  });

  it('MY-R4: my_day_clips에서 그 챌린지 행만 골라 영상 한 줄로 바꾸고 입력 항목은 행의 fields를 쓴다', () => {
    const data = [row('r1', 'c1'), row('r2', 'c2'), row('r3', 'c1', { captured_at: '2026-11-25T02:00:00Z' })];
    const res = myReelFromDayClips(data, 'c1');
    expect(res.clips.map((c) => c.record_id)).toEqual(['r1', 'r3']);
    expect(res.clips[0]).toEqual({
      record_id: 'r1',
      video_path: 'u/r1.mp4',
      thumb_path: 'u/r1.jpg',
      duration_ms: 3000,
      captured_at: '2026-11-25T01:00:00Z',
      values: { amount: 4500 },
      video_expired: false,
      memo: null,
    });
    expect(res.fields.map((f) => f.key)).toEqual(['amount', 'memo']); // sort_order 순
    expect(res.fields[0]).toMatchObject({ options: null, required: false, unit: '원' });
  });

  it('REEL-R4: 내 하루 영상 클립도 메모를 읽고, 없거나 문자열이 아니면 null', () => {
    const data = [
      row('r1', 'c1', { memo: '오늘도 완주' }),
      row('r2', 'c1', { captured_at: '2026-11-25T02:00:00Z', memo: 7 }),
      row('r3', 'c1', { captured_at: '2026-11-25T03:00:00Z', memo: null }),
    ];
    expect(myReelFromDayClips(data, 'c1').clips.map((c) => c.memo)).toEqual(['오늘도 완주', null, null]);
  });

  it('MY-R4: 그 챌린지 기록이 없으면 빈 영상과 빈 입력 항목', () => {
    expect(myReelFromDayClips([row('r2', 'c2')], 'c1')).toEqual({ clips: [], fields: [] });
    expect(myReelFromDayClips(null, 'c1')).toEqual({ clips: [], fields: [] });
  });
});

describe('fetchReel (내 영상)', () => {
  function fake() {
    const calls: string[] = [];
    const client = {
      rpc: async (name: string, args: unknown) => {
        calls.push(`rpc.${name}(${JSON.stringify(args)})`);
        return { data: [row('r1', 'c1'), row('r2', 'c2', { video_expired: true, video_path: null })], error: null };
      },
      from: (t: string) => {
        calls.push(`from.${t}`);
        throw new Error('challenge_fields를 읽으면 안 된다');
      },
      storage: {
        from: () => ({
          createSignedUrls: async (paths: string[]) => {
            calls.push(`sign(${paths.join(',')})`);
            return { data: paths.map((p) => ({ path: p, signedUrl: `https://u/${p}` })), error: null };
          },
        }),
      },
    };
    return { client: client as unknown as SupabaseClient, calls };
  }

  it('MY-R4: 내 영상이면 day_reel 대신 my_day_clips에서 그 챌린지만 읽고 challenge_fields는 읽지 않는다', async () => {
    const { client, calls } = fake();
    const res = await fetchReel(client, 'c1', 'me', '2026-11-25', 'me');
    expect(calls).toEqual(['rpc.my_day_clips({"p_day":"2026-11-25"})', 'sign(u/r1.mp4)']);
    expect(res.clips.map((c) => c.record_id)).toEqual(['r1']);
    expect(res.fields.map((f) => f.key)).toEqual(['amount', 'memo']);
    expect(res.urls).toEqual({ 'u/r1.mp4': 'https://u/u/r1.mp4' });
  });

  it('MY-R4: 서버 오류는 던진다', async () => {
    const client = { rpc: async () => ({ data: null, error: { message: 'boom' } }) } as unknown as SupabaseClient;
    await expect(fetchReel(client, 'c1', 'me', '2026-11-25', 'me')).rejects.toThrow('boom');
  });
});
