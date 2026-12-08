import type { QueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';

import { RpcError, rpcErrorMessage } from '@/src/features/challenges';

import { alarmKeys } from './queryKeys';
import { alarmSchema, toAlarmRpcArgs, type AlarmSettings } from './schema';
import { alarmStrings as s } from './strings';

// 알림 쓰기(CHL-R19, R22, R23). 권한·개수·겹침·끝난 챌린지는 서버(set_challenge_alarms)가 다시 확인한다.

async function rpc(client: SupabaseClient, name: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await client.rpc(name, args);
  if (error) throw new RpcError(error.message);
}

/** 챌린지 알림과 다시 알림을 한 번에 바꾼다. 빈 목록이면 모두 끈다 */
export async function setChallengeAlarms(
  client: SupabaseClient,
  challengeId: string,
  settings: AlarmSettings,
): Promise<void> {
  const parsed = alarmSchema.parse(settings) as AlarmSettings;
  await rpc(client, 'set_challenge_alarms', toAlarmRpcArgs(challengeId, parsed));
}

/** 그 회차의 다시 알림을 멈춘다(본인 회차만, 서버가 확인). 실패하면 던진다(대기열이 다시 보낸다) */
export async function dismissChallengeAlarm(client: SupabaseClient, runId: string): Promise<void> {
  await rpc(client, 'dismiss_challenge_alarm', { p_run_id: runId });
}

const ALARM_ERRORS: Record<string, string> = {
  invalid_alarms: s.errors.invalid,
  alarm_limit_reached: s.errors.tooMany,
  alarm_overlap: s.errors.overlap,
};

/** 알림 저장 오류를 화면 문구로. 알림 전용 코드 말고는 챌린지 공용 문구(not_allowed, challenge_ended 등)를 쓴다 */
export function alarmErrorMessage(e: unknown): string {
  if (e instanceof RpcError) return ALARM_ERRORS[e.code] ?? rpcErrorMessage(e.code);
  return rpcErrorMessage('unknown');
}

export type SetAlarmsVars = { challengeId: string; settings: AlarmSettings };

export function setAlarmsOptions(
  qc: QueryClient,
  save: (challengeId: string, settings: AlarmSettings) => Promise<void>,
) {
  return {
    mutationFn: ({ challengeId, settings }: SetAlarmsVars) => save(challengeId, settings),
    onSuccess: (_d: void, v: SetAlarmsVars) => qc.invalidateQueries({ queryKey: alarmKeys.detail(v.challengeId) }),
  };
}
