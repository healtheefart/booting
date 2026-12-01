import { rpcErrorMessage as challengeErrorMessage } from '@/src/features/challenges';
import { rpcErrorMessage } from '@/src/features/groups';

import { nudgeStrings as S } from './nudge-strings';

// 찌르기 버튼 상태와 오류 문구(SOC-R3, R10). 대상 판정은 DB(send_nudge)가 다시 한다(core-beliefs 7).

export type NudgeTarget = { recorded_today: boolean; cooldown_until: string | null };
export type NudgeButtonState = { visible: boolean; enabled: boolean; label: string };

/** 남은 초를 분으로 올림(61초 → 2분) */
const minutesLeft = (seconds: number): number => Math.ceil(seconds / 60);

/**
 * `nudge_targets` 한 행의 버튼 상태. 예산형은 버튼을 보이지 않는다.
 * 오늘 기록한 사람은 '오늘 기록함'(비활성), 1시간 제한 중이면 남은 분(올림, 비활성), 그 밖은 '찌르기'.
 */
export function nudgeButtonState(
  t: NudgeTarget,
  challengeType: 'proof' | 'budget' | 'accumulate',
  now: Date,
): NudgeButtonState {
  if (challengeType === 'budget') return { visible: false, enabled: false, label: S.button };
  if (t.recorded_today) return { visible: true, enabled: false, label: S.recordedToday };
  if (t.cooldown_until) {
    const left = (Date.parse(t.cooldown_until) - now.getTime()) / 1000;
    if (left > 0) return { visible: true, enabled: false, label: S.cooldown(minutesLeft(left)) };
  }
  return { visible: true, enabled: true, label: S.button };
}

/**
 * 찌르기 제한 문구('N분 뒤에…')가 다음에 바뀌는 시각(SOC-R3, #104). 화면의 깨울 시각 후보로 넣어
 * 남은 분이 1분마다 줄게 한다(서버 폴링이 아니라 로컬 타이머 하나, core-beliefs 10).
 * 남은 1분 이하이면 제한이 풀리는 시각, 이미 풀렸거나 제한이 없으면 null.
 */
export function nudgeCooldownWakeAt(cooldownUntil: string | null, now: Date): Date | null {
  if (!cooldownUntil) return null;
  const until = Date.parse(cooldownUntil);
  const leftMs = until - now.getTime();
  if (!(leftMs > 0)) return null;
  // 문구의 분 수는 올림이라, 남은 시간이 (분 수 − 1)분이 되는 순간 하나 줄어든다
  return new Date(until - (Math.ceil(leftMs / 60_000) - 1) * 60_000);
}

/** `send_nudge` 오류 코드(P0001 message)와 detail을 문구로. `nudge_cooldown`의 detail은 남은 초다. */
export function nudgeErrorMessage(code: string, detail?: string | null): string {
  if (code === 'nudge_cooldown') {
    const seconds = Number(detail);
    return detail && Number.isFinite(seconds) && seconds > 0 ? S.cooldown(minutesLeft(seconds)) : S.cooldownUnknown;
  }
  if (Object.prototype.hasOwnProperty.call(S.errors, code)) return S.errors[code] as string;
  if (code === 'not_participant') return challengeErrorMessage(code);
  return rpcErrorMessage(code);
}
