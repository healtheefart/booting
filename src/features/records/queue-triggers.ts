// 업로드 대기열을 깨우는 때(REC-R6, REC-R14, ADR-0009). 백그라운드 업로드는 하지 않는다.
//  - 앱 시작(앞에 있을 때), AppState가 active로 바뀔 때, 네트워크가 돌아올 때
//  - 앱이 앞에 있는 동안 미뤄 둔 작업의 `nextWakeAt()` 시각에 맞춘 타이머(작업 목록이 바뀔 때마다 다시 건다)

export type TriggerDeps = {
  process(): Promise<void>;
  nextWakeAt(): number | null;
  subscribeJobs(fn: () => void): () => void;
  appState: {
    currentState: string | null | undefined;
    addEventListener(type: 'change', listener: (state: string) => void): { remove(): void };
  };
  connectivity: { start(onRecovered: () => void): () => void };
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  onError?(error: unknown): void;
};

/** 시작한다. 해제 함수를 돌려준다. */
export function startQueueTriggers(deps: TriggerDeps): () => void {
  let timer: unknown = null;
  let active = deps.appState.currentState === 'active';
  let stopped = false;

  const clearTimer = () => {
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  };

  const arm = () => {
    clearTimer();
    if (!active || stopped) return;
    const wake = deps.nextWakeAt();
    if (wake === null) return;
    timer = deps.setTimer(
      () => {
        timer = null;
        run();
      },
      Math.max(0, wake - deps.now()),
    );
  };

  const run = () => {
    // 처리가 끝날 때마다 타이머를 다시 건다: 시작 직후처럼 저장 알림 없이 미뤄 둔 작업이 드러나는 경우가 있다.
    deps
      .process()
      .catch((e: unknown) => deps.onError?.(e))
      .then(() => arm());
  };

  if (active) run();

  const appSub = deps.appState.addEventListener('change', (state) => {
    active = state === 'active';
    if (active) run();
    arm();
  });
  const stopNet = deps.connectivity.start(() => {
    if (active) run();
  });
  const unsubJobs = deps.subscribeJobs(arm);

  return () => {
    stopped = true;
    clearTimer();
    appSub.remove();
    stopNet();
    unsubJobs();
  };
}
