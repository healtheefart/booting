// 3초 고정 녹화 흐름(REC-R2·R3, 05-records 설계 "화면" 절). 카메라 화면(camera.tsx)은 이 컨트롤러만 부른다.
// - 한 번 누르면 3초 동안 찍고 저절로 멈춘다. 녹화 중 다시 눌러도 무시한다(중간 정지 없음).
// - 3초 전에 끊기면(취소, 녹화기가 스스로 끝냄, 잰 길이 2500ms 미만) 파일을 지우고 interrupted를 알린다.
// - duration_ms는 DB 제약(2500~3500) 위쪽만 자른다. 아래쪽은 올리지 않고 버린다.

export const RECORD_MS = 3000;
/** DB `records.duration_ms` 하한. 이보다 짧게 잰 클립은 끊긴 것으로 보고 버린다. */
export const DB_MIN_DURATION_MS = 2500;
/** DB `records.duration_ms` 상한(3초 자동 정지의 오차 여유) */
export const DB_MAX_DURATION_MS = 3500;
/** 멈춘 뒤 파일 경로 콜백을 기다리는 최대 시간. 넘으면 실패로 처리해 화면이 멈추지 않게 한다. */
export const FINISH_TIMEOUT_MS = 3000;

/** 녹화기가 알려 주는 길이(초)를 우선 쓰고, 없으면 녹화를 시작한 뒤 지난 시간(ms)을 쓴다. */
export function pickDurationMs(recorderSeconds: number, elapsedMs: number): number {
  return Number.isFinite(recorderSeconds) && recorderSeconds > 0 ? Math.round(recorderSeconds * 1000) : elapsedMs;
}

/** DB 상한(3500ms)을 넘지 않게 자른다. 2500ms 미만은 컨트롤러가 interrupted로 버리므로 여기 오지 않는다. */
export function clampDurationMs(ms: number): number {
  return Math.min(Math.round(ms), DB_MAX_DURATION_MS);
}

/** 화면에 보여 줄 남은 초(3 → 0) */
export function remainingSeconds(elapsedMs: number): number {
  return Math.max(0, Math.min(3, Math.ceil((RECORD_MS - elapsedMs) / 1000)));
}

export type CaptureResult =
  { kind: 'clip'; uri: string; durationMs: number } | { kind: 'interrupted' } | { kind: 'error' };

/** vision-camera `Recorder`에서 쓰는 부분 */
export type RecorderLike = {
  readonly recordedDuration: number;
  startRecording(onFinished: (filePath: string, reason: string) => void, onError: (e: Error) => void): Promise<void>;
  stopRecording(): Promise<void>;
  cancelRecording(): Promise<void>;
};

export type CaptureDeps = {
  createRecorder(): Promise<RecorderLike>;
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  deleteFile(path: string): Promise<void>;
  onResult(result: CaptureResult): void;
};

export type CaptureController = {
  press(): Promise<void>;
  /** 앱이 백그라운드로 가는 등 3초 전에 녹화를 버릴 때. interrupted를 알리고 생긴 파일은 지운다. */
  cancel(): Promise<void>;
  isBusy(): boolean;
};

type State = 'idle' | 'starting' | 'recording' | 'stopping';

export function createCaptureController(deps: CaptureDeps): CaptureController {
  let state: State = 'idle';
  let recorder: RecorderLike | null = null;
  let timer: unknown = null;
  let startedAt = 0;
  /** 이번 녹화를 버렸는지. 녹화마다 새 객체라 지난 녹화의 늦은 콜백이 새 녹화에 섞이지 않는다. */
  let session = { discarded: false };
  let resolveFinished: (path: string | null) => void = () => undefined;
  let finished: Promise<string | null> = Promise.resolve(null);

  const clearTimer = () => {
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  };

  const finalize = () => {
    clearTimer();
    state = 'idle';
    recorder = null;
  };

  const fail = () => {
    session.discarded = true;
    deps.onResult({ kind: 'error' });
    finalize();
  };

  const interrupt = (keepBusy = false) => {
    session.discarded = true;
    deps.onResult({ kind: 'interrupted' });
    if (!keepBusy) finalize();
  };

  /** 버린 녹화의 뒷정리. 그 사이 새 녹화가 시작됐으면 새 녹화의 상태·타이머를 건드리지 않는다. */
  const finishStale = (owner: { discarded: boolean }) => {
    if (session === owner) finalize();
  };

  const discardFile = (path: string) => deps.deleteFile(path).catch(() => undefined);

  /** 파일이 나왔을 때 길이를 재서 클립으로 넘기거나, 2500ms 미만이면 지우고 interrupted로 알린다. */
  const settle = async (path: string, durationMs: number) => {
    if (durationMs < DB_MIN_DURATION_MS) {
      interrupt();
      await discardFile(path);
      return;
    }
    deps.onResult({ kind: 'clip', uri: path, durationMs: clampDurationMs(durationMs) });
    finalize();
  };

  const doStop = async (): Promise<void> => {
    const rec = recorder;
    if (rec === null || state !== 'recording') return;
    const current = session;
    state = 'stopping';
    clearTimer();
    const elapsedMs = deps.now() - startedAt;
    try {
      await rec.stopRecording();
    } catch {
      if (!current.discarded) fail();
      return;
    }
    let waitTimer: unknown = null;
    const timeout = new Promise<null>((resolve) => {
      waitTimer = deps.setTimer(() => resolve(null), FINISH_TIMEOUT_MS);
    });
    const path = await Promise.race([finished, timeout]);
    deps.clearTimer(waitTimer);
    if (current.discarded) {
      if (path !== null) await discardFile(path);
      return;
    }
    if (path === null) {
      fail();
      return;
    }
    await settle(path, pickDurationMs(rec.recordedDuration, elapsedMs));
  };

  return {
    async press() {
      if (state !== 'idle') return;
      state = 'starting';
      const current = { discarded: false };
      session = current;
      finished = new Promise<string | null>((resolve) => {
        resolveFinished = resolve;
      });
      let rec: RecorderLike;
      try {
        rec = await deps.createRecorder();
      } catch {
        if (current.discarded) finishStale(current);
        else fail();
        return;
      }
      recorder = rec;
      try {
        await rec.startRecording(
          (path) => {
            if (current.discarded) {
              void discardFile(path);
            } else if (state === 'recording' && session === current) {
              // 3초 타이머 전에 녹화기가 스스로 끝났다(전화 등). 길이와 상관없이 끊긴 클립이라 버린다(REC-R2).
              interrupt();
              void discardFile(path);
            } else {
              resolveFinished(path);
            }
          },
          () => {
            if (current.discarded) return;
            if (state === 'stopping') resolveFinished(null);
            else if (state === 'recording') {
              // 녹화기가 남지 않게 취소하고 실패로 알린다
              void rec.cancelRecording().catch(() => undefined);
              fail();
            } else if (state !== 'idle') fail();
          },
        );
      } catch {
        if (current.discarded) finishStale(current);
        else fail();
        return;
      }
      if (current.discarded) {
        await rec.cancelRecording().catch(() => undefined);
        finishStale(current);
        return;
      }
      startedAt = deps.now();
      state = 'recording';
      timer = deps.setTimer(() => void doStop(), RECORD_MS);
    },

    async cancel() {
      if (state === 'idle') return;
      const rec = recorder;
      const wasStarting = state === 'starting';
      // 결과를 먼저 알린다. 시작 중이면 press가 시작이 끝나는 대로 녹화기를 취소하고 비운다.
      interrupt(wasStarting);
      resolveFinished(null);
      if (!wasStarting && rec !== null) await rec.cancelRecording().catch(() => undefined);
    },

    isBusy: () => state !== 'idle',
  };
}
