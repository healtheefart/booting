import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { dismissChallengeAlarm, setAlarmsOptions, setChallengeAlarms } from './mutations';
import { fetchAlarmDraft } from './queries';
import { alarmKeys } from './queryKeys';

// 훅은 연결만 한다. 읽기는 queries.ts, 쓰기는 mutations.ts, 키는 queryKeys.ts.
export const useChallengeAlarms = (challengeId: string, enabled = true) =>
  useQuery({
    queryKey: alarmKeys.detail(challengeId),
    queryFn: () => fetchAlarmDraft(getSupabase(), challengeId),
    enabled,
  });

export function useSetChallengeAlarms() {
  const qc = useQueryClient();
  return useMutation(setAlarmsOptions(qc, (id, settings) => setChallengeAlarms(getSupabase(), id, settings)));
}

export const dismissWithSupabase = (runId: string): Promise<void> => dismissChallengeAlarm(getSupabase(), runId);
