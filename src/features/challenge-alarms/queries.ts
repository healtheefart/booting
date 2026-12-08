import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { draftOfSettings, type AlarmDraft } from './schema';

// 알림 읽기(CHL-R23 수정 화면). 읽기는 RLS가 같은 그룹 현재 멤버만 통과시킨다. 오류는 던진다.

const alarmRows = z.array(z.object({ weekdays: z.array(z.number()), at_time: z.string() }));
const repeatRow = z.object({
  alarm_repeat_interval_min: z.number().nullable(),
  alarm_repeat_count: z.number().nullable(),
});

/** 지금 정해진 알림을 편집 값으로 읽는다(만든 순서). 챌린지가 없으면 빈 설정 */
export async function fetchAlarmDraft(client: SupabaseClient, challengeId: string): Promise<AlarmDraft> {
  const [alarms, challenge] = await Promise.all([
    client
      .from('challenge_alarms')
      .select('weekdays, at_time')
      .eq('challenge_id', challengeId)
      .order('created_at', { ascending: true }),
    client
      .from('challenges')
      .select('alarm_repeat_interval_min, alarm_repeat_count')
      .eq('id', challengeId)
      .maybeSingle(),
  ]);
  if (alarms.error) throw alarms.error;
  if (challenge.error) throw challenge.error;
  const rows = alarmRows.parse(alarms.data ?? []);
  const repeat = challenge.data ? repeatRow.parse(challenge.data) : null;
  return draftOfSettings(rows, {
    intervalMin: repeat?.alarm_repeat_interval_min ?? null,
    count: repeat?.alarm_repeat_count ?? null,
  });
}
