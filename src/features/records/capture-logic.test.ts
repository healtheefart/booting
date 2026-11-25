import {
  FINISH_TIMEOUT_MS,
  MAX_RECORD_MS,
  MIN_RECORD_MS,
  clampDurationMs,
  createCaptureController,
  pickDurationMs,
  remainingSeconds,
  type CaptureResult,
  type RecorderLike,
} from './capture-logic';

describe('REC-R2 길이 판정', () => {
  it('REC-R2: 2초 미만은 버리고 2초부터 남긴다', () => {
    expect(MIN_RECORD_MS).toBe(2000);
    expect(MAX_RECORD_MS).toBe(5000);
    expect(pickDurationMs(1.99, 0) < MIN_RECORD_MS).toBe(true);
    expect(pickDurationMs(2, 0)).toBe(2000);
  });

  it('REC-R2: 길이는 녹화기 값(초)을 우선하고 없으면 눌러 둔 시간을 쓴다', () => {
    expect(pickDurationMs(3.2, 9999)).toBe(3200);
    expect(pickDurationMs(0, 2600)).toBe(2600);
    expect(pickDurationMs(Number.NaN, 2600)).toBe(2600);
  });

  it('REC-R2: DB 상한(5500ms)을 넘지 않게 맞춘다', () => {
    expect(clampDurationMs(5600)).toBe(5500);
    expect(clampDurationMs(4999.6)).toBe(5000);
    expect(clampDurationMs(2000)).toBe(2000);
  });

  it('REC-R2: 남은 시간은 5초에서 줄어든다', () => {
    expect(remainingSeconds(0)).toBe(5);
    expect(remainingSeconds(1)).toBe(5);
    expect(remainingSeconds(1500)).toBe(4);
    expect(remainingSeconds(4999)).toBe(1);
    expect(remainingSeconds(5000)).toBe(0);
    expect(remainingSeconds(9000)).toBe(0);
  });
});

type FakeRecorder = RecorderLike & {
  finish(path: string): void;
  fail(e: Error): void;
  duration: number;
  stopped: boolean;
  cancelled: boolean;
};

function fakeRecorder(): FakeRecorder {
  let onFinished: (p: string, r: string) => void = () => undefined;
  let onError: (e: Error) => void = () => undefined;
  const r: FakeRecorder = {
    duration: 0,
    stopped: false,
    cancelled: false,
    get recordedDuration() {
      return r.duration;
    },
    async startRecording(f, e) {
      onFinished = f;
      onError = e;
    },
    async stopRecording() {
      r.stopped = true;
    },
    async cancelRecording() {
      r.cancelled = true;
    },
    finish: (p) => onFinished(p, 'stopped'),
    fail: (e) => onError(e),
  };
  return r;
}

function setup() {
  let t = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  let nextId = 1;
  const rec = fakeRecorder();
  const deleted: string[] = [];
  const results: CaptureResult[] = [];
  const controller = createCaptureController({
    createRecorder: async () => rec,
    now: () => t,
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { at: t + ms, fn });
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id as number);
    },
    deleteFile: async (p) => {
      deleted.push(p);
    },
    onResult: (r) => results.push(r),
  });
  const advance = async (ms: number) => {
    t += ms;
    for (const [id, tm] of [...timers]) {
      if (tm.at <= t) {
        timers.delete(id);
        tm.fn();
      }
    }
    await flush();
  };
  return { controller, rec, deleted, results, advance, timers };
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('createCaptureController', () => {
  it('REC-R2: 2초 이상 누르고 떼면 클립을 돌려준다', async () => {
    const s = setup();
    await s.controller.press();
    await s.advance(3000);
    s.rec.duration = 3.01;
    const stopping = s.controller.release();
    await flush();
    s.rec.finish('/tmp/a.mp4');
    await stopping;
    expect(s.rec.stopped).toBe(true);
    expect(s.results).toEqual([{ kind: 'clip', uri: '/tmp/a.mp4', durationMs: 3010 }]);
  });

  it('REC-R2: 2초 미만이면 파일을 지우고 너무 짧다고 알린다', async () => {
    const s = setup();
    await s.controller.press();
    await s.advance(900);
    s.rec.duration = 0.9;
    const stopping = s.controller.release();
    await flush();
    s.rec.finish('/tmp/short.mp4');
    await stopping;
    expect(s.deleted).toEqual(['/tmp/short.mp4']);
    expect(s.results).toEqual([{ kind: 'too-short' }]);
  });

  it('REC-R2: 5초가 되면 손을 떼지 않아도 자동으로 멈춘다', async () => {
    const s = setup();
    await s.controller.press();
    s.rec.duration = 5;
    await s.advance(5000);
    expect(s.rec.stopped).toBe(true);
    s.rec.finish('/tmp/auto.mp4');
    await flush();
    expect(s.results).toEqual([{ kind: 'clip', uri: '/tmp/auto.mp4', durationMs: 5000 }]);
  });

  it('REC-R2: 자동으로 멈춘 뒤 손을 떼도 두 번 처리하지 않는다', async () => {
    const s = setup();
    await s.controller.press();
    s.rec.duration = 5;
    await s.advance(5000);
    s.rec.finish('/tmp/auto.mp4');
    await flush();
    await s.controller.release();
    expect(s.results).toHaveLength(1);
  });

  it('REC-R2: 녹화가 시작되기 전에 손을 떼면 시작하자마자 멈추고 버린다', async () => {
    const s = setup();
    const pressing = s.controller.press();
    const releasing = s.controller.release();
    await pressing;
    await flush();
    s.rec.finish('/tmp/instant.mp4');
    await releasing;
    await flush();
    expect(s.results).toEqual([{ kind: 'too-short' }]);
    expect(s.deleted).toEqual(['/tmp/instant.mp4']);
  });

  it('REC-R2: 이미 녹화 중이면 다시 누르는 것은 무시한다', async () => {
    const s = setup();
    await s.controller.press();
    await s.controller.press();
    expect(s.timers.size).toBe(1);
  });

  it('REC-R2: 녹화기 오류는 실패로 알리고 다시 찍을 수 있게 비운다', async () => {
    const s = setup();
    await s.controller.press();
    s.rec.fail(new Error('boom'));
    await flush();
    expect(s.results).toEqual([{ kind: 'error' }]);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 녹화기 생성이 실패해도 실패로 알린다', async () => {
    const results: CaptureResult[] = [];
    const c = createCaptureController({
      createRecorder: async () => {
        throw new Error('no camera');
      },
      now: () => 0,
      setTimer: () => 1,
      clearTimer: () => undefined,
      deleteFile: async () => undefined,
      onResult: (r) => results.push(r),
    });
    await c.press();
    expect(results).toEqual([{ kind: 'error' }]);
  });

  it('REC-R2: 앱이 백그라운드로 가면 녹화를 취소하고 결과를 남기지 않는다', async () => {
    const s = setup();
    await s.controller.press();
    await s.controller.cancel();
    expect(s.rec.cancelled).toBe(true);
    expect(s.timers.size).toBe(0);
    expect(s.results).toEqual([]);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 취소는 녹화 중이 아니면 아무 일도 하지 않는다', async () => {
    const s = setup();
    await s.controller.cancel();
    expect(s.results).toEqual([]);
  });

  it('REC-R2: 멈추는 중에 취소하면 결과를 남기지 않는다', async () => {
    const s = setup();
    await s.controller.press();
    s.rec.duration = 3;
    const stopping = s.controller.release();
    await flush();
    await s.controller.cancel();
    await stopping;
    expect(s.results).toEqual([]);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 멈추기가 실패하면 실패로 알린다', async () => {
    const s = setup();
    await s.controller.press();
    s.rec.stopRecording = async () => {
      throw new Error('stop failed');
    };
    await s.controller.release();
    expect(s.results).toEqual([{ kind: 'error' }]);
  });

  it('REC-R2: 멈춘 뒤 파일 경로 없이 오류가 오면 실패로 알린다', async () => {
    const s = setup();
    await s.controller.press();
    const stopping = s.controller.release();
    await flush();
    s.rec.fail(new Error('encode failed'));
    await stopping;
    expect(s.results).toEqual([{ kind: 'error' }]);
  });

  it('REC-R2: 멈춘 뒤 파일 경로가 끝내 오지 않으면 3초 뒤 실패로 알리고 다시 찍을 수 있게 한다', async () => {
    const s = setup();
    await s.controller.press();
    s.rec.duration = 3;
    const stopping = s.controller.release();
    await flush();
    expect(s.results).toEqual([]);
    await s.advance(FINISH_TIMEOUT_MS);
    await stopping;
    expect(s.results).toEqual([{ kind: 'error' }]);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 파일 경로가 제때 오면 대기 타이머는 지운다', async () => {
    const s = setup();
    await s.controller.press();
    s.rec.duration = 3;
    const stopping = s.controller.release();
    await flush();
    s.rec.finish('/tmp/ok.mp4');
    await stopping;
    expect(s.timers.size).toBe(0);
  });

  it('REC-R2: 녹화 시작이 실패하면 실패로 알린다', async () => {
    const s = setup();
    s.rec.startRecording = async () => {
      throw new Error('start failed');
    };
    await s.controller.press();
    expect(s.results).toEqual([{ kind: 'error' }]);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 시작하는 중에 취소하면 시작이 끝나는 대로 녹화를 취소한다', async () => {
    const s = setup();
    const pressing = s.controller.press();
    await s.controller.cancel();
    await pressing;
    expect(s.rec.cancelled).toBe(true);
    expect(s.results).toEqual([]);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 클립이 끝나면 다시 눌러 새로 찍을 수 있다', async () => {
    const s = setup();
    await s.controller.press();
    s.rec.duration = 2.5;
    const stopping = s.controller.release();
    await flush();
    s.rec.finish('/tmp/a.mp4');
    await stopping;
    expect(s.controller.isBusy()).toBe(false);
  });
});
