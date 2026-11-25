// 촬영 길이 판정과 녹화 흐름(REC-R2, 05-records 설계 "화면" 절). 카메라 화면(camera.tsx)은 이 컨트롤러만 부른다.
// - 누르고 있는 동안 녹화, 손을 떼면 멈춘다. 2초 미만이면 파일을 지우고 "너무 짧음"을 알린다.
// - 5초가 되면 손을 떼지 않아도 앱이 멈춘다. duration_ms는 DB 제약(2000~5500)에 맞춘다.

export const MIN_RECORD_MS = 2000;
export const MAX_RECORD_MS = 5000;
/** DB `records.duration_ms` 상한(5초 자동 정지의 오차 여유) */
export const DB_MAX_DURATION_MS = 5500;
/** 멈춘 뒤 파일 경로 콜백을 기다리는 최대 시간. 넘으면 실패로 처리해 화면이 멈추지 않게 한다. */
export const FINISH_TIMEOUT_MS = 3000;

/** 녹화기가 알려 주는 길이(초)를 우선 쓰고, 없으면 누르고 있던 시간(ms)을 쓴다. */
export function pickDurationMs(recorderSeconds: number, heldMs: number): number {
  return Number.isFinite(recorderSeconds) && recorderSeconds > 0 ? Math.round(recorderSeconds * 1000) : heldMs;
}

export function clampDurationMs(ms: number): number {
  return Math.min(Math.round(ms), DB_MAX_DURATION_MS);
}

/** 화면에 보여 줄 남은 초(5 → 0) */
export function remainingSeconds(elapsedMs: number): number {
  return Math.max(0, Math.min(5, Math.ceil((MAX_RECORD_MS - elapsedMs) / 1000)));
}

export type CaptureResult =
  { kind: 'clip'; uri: string; durationMs: number } | { kind: 'too-short' } | { kind: 'error' };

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
  release(): Promise<void>;
  /** 앱이 백그라운드로 가는 등 녹화를 버릴 때. 결과를 남기지 않는다. */
  cancel(): Promise<void>;
  isBusy(): boolean;
};

type State = 'idle' | 'starting' | 'recording' | 'stopping';

export function createCaptureController(deps: CaptureDeps): CaptureController {
  let state: State = 'idle';
  let recorder: RecorderLike | null = null;
  let timer: unknown = null;
  let startedAt = 0;
  let stopRequested = false;
  let cancelled = false;
  let resolveFinished: (path: string | null) => void = () => undefined;
  let finished: Promise<string | null> = Promise.resolve(null);
  let resolveIdle: () => void = () => undefined;
  let whenIdle: Promise<void> = Promise.resolve();

  const clearTimer = () => {
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  };

  const finalize = () => {
    clearTimer();
    state = 'idle';
    recorder = null;
    resolveIdle();
  };

  const fail = () => {
    deps.onResult({ kind: 'error' });
    finalize();
  };

  const doStop = async (): Promise<void> => {
    const rec = recorder;
    if (rec === null) return;
    state = 'stopping';
    clearTimer();
    const durationMs = pickDurationMs(rec.recordedDuration, deps.now() - startedAt);
    try {
      await rec.stopRecording();
    } catch {
      fail();
      return;
    }
    let waitTimer: unknown = null;
    const timeout = new Promise<null>((resolve) => {
      waitTimer = deps.setTimer(() => resolve(null), FINISH_TIMEOUT_MS);
    });
    const path = await Promise.race([finished, timeout]);
    deps.clearTimer(waitTimer);
    if (cancelled) {
      if (path !== null) await deps.deleteFile(path).catch(() => undefined);
      finalize();
      return;
    }
    if (path === null) {
      fail();
      return;
    }
    if (durationMs < MIN_RECORD_MS) {
      await deps.deleteFile(path).catch(() => undefined);
      deps.onResult({ kind: 'too-short' });
    } else {
      deps.onResult({ kind: 'clip', uri: path, durationMs: clampDurationMs(durationMs) });
    }
    finalize();
  };

  return {
    async press() {
      if (state !== 'idle') return;
      state = 'starting';
      stopRequested = false;
      cancelled = false;
      whenIdle = new Promise<void>((resolve) => {
        resolveIdle = resolve;
      });
      finished = new Promise<string | null>((resolve) => {
        resolveFinished = resolve;
      });
      let rec: RecorderLike;
      try {
        rec = await deps.createRecorder();
      } catch {
        fail();
        return;
      }
      recorder = rec;
      try {
        await rec.startRecording(
          (path) => resolveFinished(path),
          () => {
            if (state === 'stopping') resolveFinished(null);
            else if (state !== 'idle') fail();
          },
        );
      } catch {
        fail();
        return;
      }
      if (cancelled) {
        await rec.cancelRecording().catch(() => undefined);
        finalize();
        return;
      }
      startedAt = deps.now();
      state = 'recording';
      timer = deps.setTimer(() => void doStop(), MAX_RECORD_MS);
      if (stopRequested) void doStop();
    },

    release() {
      if (state === 'idle') return Promise.resolve();
      if (state === 'starting') {
        stopRequested = true;
        return whenIdle;
      }
      if (state === 'recording') return doStop();
      return whenIdle;
    },

    async cancel() {
      if (state === 'idle') return;
      cancelled = true;
      if (state === 'starting') return;
      const rec = recorder;
      clearTimer();
      resolveFinished(null);
      if (rec !== null) await rec.cancelRecording().catch(() => undefined);
      finalize();
    },

    isBusy: () => state !== 'idle',
  };
}
