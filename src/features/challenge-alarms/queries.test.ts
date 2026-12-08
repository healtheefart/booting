import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchAlarmDraft } from './queries';

const CID = '22222222-2222-4222-8222-222222222222';

type Result = { data: unknown; error: unknown };

function client(alarms: Result, challenge: Result) {
  const calls: { table: string; eq: [string, string] }[] = [];
  const from = (table: string) => ({
    select: () => ({
      eq: (col: string, v: string) => {
        calls.push({ table, eq: [col, v] });
        return {
          order: async () => alarms,
          maybeSingle: async () => challenge,
        };
      },
    }),
  });
  return { c: { from } as unknown as SupabaseClient, calls };
}

describe('fetchAlarmDraft', () => {
  it('CHL-R23: 그 챌린지의 알림과 다시 알림 설정을 편집 값으로 읽는다', async () => {
    const { c, calls } = client(
      { data: [{ weekdays: [3, 1], at_time: '07:05:00' }], error: null },
      { data: { alarm_repeat_interval_min: 20, alarm_repeat_count: 3 }, error: null },
    );
    await expect(fetchAlarmDraft(c, CID)).resolves.toEqual({
      alarms: [{ weekdays: [1, 3], hour: '07', minute: '05' }],
      repeat: { intervalMin: 20, count: 3 },
    });
    expect(calls).toEqual([
      { table: 'challenge_alarms', eq: ['challenge_id', CID] },
      { table: 'challenges', eq: ['id', CID] },
    ]);
  });

  it('CHL-R23: 알림이 없고 다시 알림이 꺼져 있으면(또는 챌린지가 없으면) 빈 설정', async () => {
    const off = client({ data: [], error: null }, { data: null, error: null });
    await expect(fetchAlarmDraft(off.c, CID)).resolves.toEqual({ alarms: [], repeat: null });
  });

  it('CHL-R23: 읽기 오류는 던진다', async () => {
    const bad = client({ data: null, error: new Error('rls') }, { data: null, error: null });
    await expect(fetchAlarmDraft(bad.c, CID)).rejects.toThrow('rls');
  });
});
