import type { SupabaseClient } from '@supabase/supabase-js';

import { NudgeError, fetchNudgeTargets, nudgeFailureMessage, sendNudge } from './nudge-queries';

// 그룹·챌린지 index가 끌어오는 네이티브 저장소는 가짜로 바꾼다(문구 함수만 쓴다).
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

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

describe('nudge queries', () => {
  it('SOC-R10: nudge_targets를 사용자 id별 상태로 바꾼다', async () => {
    const { client, calls } = fakeClient({
      nudge_targets: {
        data: [
          { user_id: 'u2', recorded_today: true, cooldown_until: null },
          { user_id: 'u3', recorded_today: false, cooldown_until: '2026-11-26T01:00:00Z' },
        ],
        error: null,
      },
    });
    await expect(fetchNudgeTargets(client, 'c1')).resolves.toEqual({
      u2: { recorded_today: true, cooldown_until: null },
      u3: { recorded_today: false, cooldown_until: '2026-11-26T01:00:00Z' },
    });
    expect(calls).toEqual([['nudge_targets', { p_challenge_id: 'c1' }]]);
    const bad = fakeClient({ nudge_targets: { data: null, error: { message: 'x' } } });
    await expect(fetchNudgeTargets(bad.client, 'c1')).rejects.toEqual({ message: 'x' });
  });

  it('SOC-R3: send_nudge 성공은 그대로, 실패는 코드와 남은 초를 담은 NudgeError', async () => {
    const ok = fakeClient({ send_nudge: { data: null, error: null } });
    await expect(sendNudge(ok.client, 'c1', 'u2')).resolves.toBeUndefined();
    expect(ok.calls).toEqual([['send_nudge', { p_challenge_id: 'c1', p_to_user_id: 'u2' }]]);

    const cool = fakeClient({ send_nudge: { data: null, error: { message: 'nudge_cooldown', details: '61' } } });
    const e = await sendNudge(cool.client, 'c1', 'u2').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(NudgeError);
    expect(e).toEqual(expect.objectContaining({ code: 'nudge_cooldown', detail: '61' }));
    expect(nudgeFailureMessage(e)).toBe('2분 뒤에 다시 찌를 수 있어요');

    const bare = fakeClient({ send_nudge: { data: null, error: {} } });
    const e2 = (await sendNudge(bare.client, 'c1', 'u2').catch((x: unknown) => x)) as NudgeError;
    expect([e2.code, e2.detail]).toEqual(['', null]);
  });

  it('SOC-R3: 코드가 없는 오류(네트워크)는 다시 시도 안내', () => {
    expect(nudgeFailureMessage(new Error('offline'))).toBe('잠시 후 다시 시도해 주세요');
    expect(nudgeFailureMessage(new NudgeError('already_recorded', null))).toBe('오늘 이미 기록했어요');
  });
});
