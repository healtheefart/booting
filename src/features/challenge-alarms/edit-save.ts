import { alarmErrorMessage } from './mutations';
import { toAlarmSettings, type AlarmDraft, type AlarmSettings } from './schema';

// 챌린지 고치기의 [저장] 하나로 챌린지 내용과 알림을 함께 저장하는 순수 로직(CHL-R23, #294).
// 알림이 실제로 바뀐 경우에만 저장한다. set_challenge_alarms를 부르면 진행 중 회차가 멈추고 채팅 안내가 남기 때문이다.

export type AlarmSavePlan =
  { kind: 'unchanged' } | { kind: 'invalid'; message: string } | { kind: 'save'; settings: AlarmSettings };

/** initial/value가 null이면(알림 절 숨김, 아직 로딩, 로딩 실패) 바뀐 것이 없다 */
export function planAlarmSave(initial: AlarmDraft | null, value: AlarmDraft | null): AlarmSavePlan {
  if (initial === null || value === null) return { kind: 'unchanged' };
  const next = toAlarmSettings(value);
  if (!next.ok) return { kind: 'invalid', message: next.message };
  const prev = toAlarmSettings(initial);
  // 시 '7'과 '07'처럼 글자만 다른 것은 설정이 같으므로 파싱한 값끼리 견준다
  if (prev.ok && JSON.stringify(prev.value) === JSON.stringify(next.value)) return { kind: 'unchanged' };
  return { kind: 'save', settings: next.value };
}

export type AlarmSaveDeps = {
  saveChallenge: () => Promise<void>;
  saveAlarms: (settings: AlarmSettings) => Promise<void>;
};

export type AlarmSaveResult = { ok: true; alarmsSaved: boolean } | { ok: false; alarmError: string };

/** 챌린지 저장 실패는 그대로 던진다(화면이 챌린지 오류로 보인다). 알림 저장 실패만 alarmError로 돌려준다 */
export async function saveChallengeAndAlarms(plan: AlarmSavePlan, deps: AlarmSaveDeps): Promise<AlarmSaveResult> {
  if (plan.kind === 'invalid') return { ok: false, alarmError: plan.message };
  await deps.saveChallenge();
  if (plan.kind === 'unchanged') return { ok: true, alarmsSaved: false };
  try {
    await deps.saveAlarms(plan.settings);
  } catch (e) {
    return { ok: false, alarmError: alarmErrorMessage(e) };
  }
  return { ok: true, alarmsSaved: true };
}
