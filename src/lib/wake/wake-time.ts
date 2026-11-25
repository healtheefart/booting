import { addDays, dayKeyOf, dayKeyStart } from '@/src/lib/day-key';

// 시간이 지나면 바뀌는 화면 상태(기록 버튼, 시작 전·끝남)를 다시 판정할 시각(CTAB-R4, REC-R7).
// 폴링하지 않고(core-beliefs 10) 가장 이른 시각에 타이머 하나만 건다.

/** 지금보다 뒤인 후보 시각과 다음 하루 경계(KST 04:00) 가운데 가장 이른 시각(ms) */
export function nextWakeAt(now: Date, candidates: readonly (Date | null | undefined)[]): number {
  const nowMs = now.getTime();
  const boundary = dayKeyStart(addDays(dayKeyOf(now), 1)).getTime();
  let wake = boundary;
  for (const c of candidates) {
    if (c === null || c === undefined) continue;
    const ms = c.getTime();
    if (ms > nowMs && ms < wake) wake = ms;
  }
  return wake;
}

// 타이머가 조금 일찍 울려도 경계를 넘긴 뒤에 판정하도록 조금 늦게 깬다.
const WAKE_SLACK_MS = 250;

export type WakeTimerDeps = {
  wakeAt: number | null;
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  onWake(): void;
};

/** `wakeAt`에 `onWake`를 한 번 부르는 타이머를 건다. 해제 함수를 돌려준다. */
export function armWakeTimer(deps: WakeTimerDeps): () => void {
  if (deps.wakeAt === null) return () => undefined;
  const delay = Math.max(0, deps.wakeAt - deps.now()) + WAKE_SLACK_MS;
  const handle = deps.setTimer(deps.onWake, delay);
  return () => deps.clearTimer(handle);
}
