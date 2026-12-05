import {
  DB_MAX_DURATION_MS,
  DB_MIN_DURATION_MS,
  FINISH_TIMEOUT_MS,
  RECORD_MS,
  clampDurationMs,
  createCaptureController,
  pickDurationMs,
  remainingSeconds,
  type CaptureResult,
  type RecorderLike,
} from './capture-logic';

describe('REC-R2 길이 판정', () => {
  it('REC-R2: 녹화 길이는 3초로 고정하고 DB 범위는 2500~3500ms다', () => {
    expect(RECORD_MS).toBe(3000);
    expect(DB_MIN_DURATION_MS).toBe(2500);
    expect(DB_MAX_DURATION_MS).toBe(3500);
  });

  it('REC-R2: 길이는 녹화기 값(초)을 우선하고 없으면 지난 시간을 쓴다', () => {
    expect(pickDurationMs(3.2, 9999)).toBe(3200);
    expect(pickDurationMs(0, 2600)).toBe(2600);
    expect(pickDurationMs(Number.NaN, 2600)).toBe(2600);
  });

  it('REC-R2: durationMs는 2500~3500으로 맞춤', () => {
    // 위쪽(3500)만 자른다. 2500 미만은 올리지 않고 컨트롤러가 interrupted로 버린다.
    expect(clampDurationMs(3600)).toBe(3500);
    expect(clampDurationMs(2999.6)).toBe(3000);
    expect(clampDurationMs(2500)).toBe(2500);
    expect(clampDurationMs(3500)).toBe(3500);
  });

  it('REC-R2: 남은 시간은 3초에서 줄어든다', () => {
    expect(remainingSeconds(0)).toBe(3);
    expect(remainingSeconds(1)).toBe(3);
    expect(remainingSeconds(1500)).toBe(2);
    expect(remainingSeconds(2999)).toBe(1);
    expect(remainingSeconds(3000)).toBe(0);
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

/** 3초 타이머로 저절로 멈춘 뒤 파일 경로를 기다리는 상태까지 보낸다 */
async function recordUntilAutoStop(s: ReturnType<typeof setup>, duration = 3) {
  await s.controller.press();
  s.rec.duration = duration;
  await s.advance(RECORD_MS);
}

describe('createCaptureController', () => {
  it('REC-R2: press 한 번이면 녹화를 시작하고 3000ms 뒤 저절로 stopRecording', async () => {
    const s = setup();
    await s.controller.press();
    expect(s.controller.isBusy()).toBe(true);
    await s.advance(RECORD_MS - 1);
    expect(s.rec.stopped).toBe(false);
    s.rec.duration = 3.01;
    await s.advance(1);
    expect(s.rec.stopped).toBe(true);
    s.rec.finish('/tmp/a.mp4');
    await flush();
    expect(s.results).toEqual([{ kind: 'clip', uri: '/tmp/a.mp4', durationMs: 3010 }]);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 녹화 중 press를 다시 눌러도 무시', async () => {
    const s = setup();
    await s.controller.press();
    await s.advance(1000);
    await s.controller.press();
    expect(s.timers.size).toBe(1);
    expect(s.rec.stopped).toBe(false);
    expect(s.results).toEqual([]);
    s.rec.duration = 3;
    await s.advance(RECORD_MS - 1000);
    expect(s.rec.stopped).toBe(true);
    s.rec.finish('/tmp/a.mp4');
    await flush();
    expect(s.results).toEqual([{ kind: 'clip', uri: '/tmp/a.mp4', durationMs: 3000 }]);
  });

  it('REC-R2: 저절로 멈추는 중에 press를 눌러도 두 번 처리하지 않는다', async () => {
    const s = setup();
    await recordUntilAutoStop(s);
    await s.controller.press();
    s.rec.finish('/tmp/a.mp4');
    await flush();
    expect(s.results).toHaveLength(1);
  });

  it('REC-R2: 3초 전에 cancel되면 결과는 interrupted이고 파일을 지움', async () => {
    const s = setup();
    await s.controller.press();
    await s.advance(1000);
    await s.controller.cancel();
    expect(s.rec.cancelled).toBe(true);
    expect(s.timers.size).toBe(0);
    expect(s.results).toEqual([{ kind: 'interrupted' }]);
    expect(s.controller.isBusy()).toBe(false);
    // 취소한 뒤 녹화기가 파일을 내놓으면 남기지 않고 지운다
    s.rec.finish('/tmp/cut.mp4');
    await flush();
    expect(s.deleted).toEqual(['/tmp/cut.mp4']);
    expect(s.results).toEqual([{ kind: 'interrupted' }]);
  });

  it('REC-R2: 녹화기 오류면 error', async () => {
    const s = setup();
    await s.controller.press();
    await s.advance(1000);
    s.rec.fail(new Error('boom'));
    await flush();
    expect(s.results).toEqual([{ kind: 'error' }]);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 3500ms를 넘게 잰 클립은 3500으로 맞춤', async () => {
    const s = setup();
    await recordUntilAutoStop(s, 3.8);
    s.rec.finish('/tmp/long.mp4');
    await flush();
    expect(s.results).toEqual([{ kind: 'clip', uri: '/tmp/long.mp4', durationMs: 3500 }]);
  });

  it('REC-R2: 잰 길이가 2500ms 미만이면 올려 맞추지 않고 파일을 지운 뒤 interrupted', async () => {
    const s = setup();
    await recordUntilAutoStop(s, 2.2);
    s.rec.finish('/tmp/short.mp4');
    await flush();
    expect(s.results).toEqual([{ kind: 'interrupted' }]);
    expect(s.deleted).toEqual(['/tmp/short.mp4']);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 녹화기가 2500ms 전에 스스로 끝나면 clip이 아니라 interrupted이고 파일을 지움', async () => {
    const s = setup();
    await s.controller.press();
    await s.advance(1200);
    s.rec.duration = 1.2;
    s.rec.finish('/tmp/early.mp4');
    await flush();
    expect(s.results).toEqual([{ kind: 'interrupted' }]);
    expect(s.deleted).toEqual(['/tmp/early.mp4']);
    expect(s.timers.size).toBe(0);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 3초 전에 녹화기가 스스로 끝나면 길이가 2500ms를 넘어도 interrupted이고 파일을 지움', async () => {
    const s = setup();
    await s.controller.press();
    await s.advance(2800);
    s.rec.duration = 2.8;
    s.rec.finish('/tmp/cut.mp4');
    await flush();
    expect(s.results).toEqual([{ kind: 'interrupted' }]);
    expect(s.deleted).toEqual(['/tmp/cut.mp4']);
    expect(s.timers.size).toBe(0);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 녹화 중 오류가 나면 녹화기를 취소해 남기지 않음', async () => {
    const s = setup();
    await s.controller.press();
    await s.advance(1000);
    s.rec.fail(new Error('boom'));
    await flush();
    expect(s.rec.cancelled).toBe(true);
    expect(s.timers.size).toBe(0);
  });

  it('REC-R2: 시작 중 오류로 끝난 뒤 다시 누른 녹화를 앞 녹화가 지우지 않음', async () => {
    const s = setup();
    let release: () => void = () => undefined;
    const original = s.rec.startRecording.bind(s.rec);
    let first = true;
    s.rec.startRecording = async (f, e) => {
      await original(f, e);
      if (first) {
        first = false;
        e(new Error('start glitch'));
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
    };
    const pressing = s.controller.press();
    await flush();
    expect(s.results).toEqual([{ kind: 'error' }]);
    await s.controller.press();
    expect(s.controller.isBusy()).toBe(true);
    release();
    await pressing;
    expect(s.controller.isBusy()).toBe(true);
    s.rec.stopped = false;
    await s.advance(RECORD_MS);
    expect(s.rec.stopped).toBe(true);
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

  it('REC-R2: 취소는 녹화 중이 아니면 아무 일도 하지 않는다', async () => {
    const s = setup();
    await s.controller.cancel();
    expect(s.results).toEqual([]);
  });

  it('REC-R2: 멈추는 중에 취소하면 interrupted 하나만 남기고 파일을 지운다', async () => {
    const s = setup();
    await recordUntilAutoStop(s);
    await s.controller.cancel();
    s.rec.finish('/tmp/late.mp4');
    await flush();
    expect(s.results).toEqual([{ kind: 'interrupted' }]);
    expect(s.deleted).toEqual(['/tmp/late.mp4']);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 멈추기가 실패하면 실패로 알린다', async () => {
    const s = setup();
    await s.controller.press();
    s.rec.stopRecording = async () => {
      throw new Error('stop failed');
    };
    await s.advance(RECORD_MS);
    expect(s.results).toEqual([{ kind: 'error' }]);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 멈춘 뒤 파일 경로 없이 오류가 오면 실패로 알린다', async () => {
    const s = setup();
    await recordUntilAutoStop(s);
    s.rec.fail(new Error('encode failed'));
    await flush();
    expect(s.results).toEqual([{ kind: 'error' }]);
  });

  it('REC-R2: 멈춘 뒤 파일 경로가 끝내 오지 않으면 3초 뒤 실패로 알리고 다시 찍을 수 있게 한다', async () => {
    const s = setup();
    await recordUntilAutoStop(s);
    expect(s.results).toEqual([]);
    await s.advance(FINISH_TIMEOUT_MS);
    expect(s.results).toEqual([{ kind: 'error' }]);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 파일 경로가 제때 오면 대기 타이머는 지운다', async () => {
    const s = setup();
    await recordUntilAutoStop(s);
    s.rec.finish('/tmp/ok.mp4');
    await flush();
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

  it('REC-R2: 시작하는 중에 취소하면 시작이 끝나는 대로 녹화를 취소하고 interrupted', async () => {
    const s = setup();
    const pressing = s.controller.press();
    await s.controller.cancel();
    await pressing;
    expect(s.rec.cancelled).toBe(true);
    expect(s.results).toEqual([{ kind: 'interrupted' }]);
    expect(s.timers.size).toBe(0);
    expect(s.controller.isBusy()).toBe(false);
  });

  it('REC-R2: 클립이 끝나면 다시 눌러 새로 찍을 수 있다', async () => {
    const s = setup();
    await recordUntilAutoStop(s);
    s.rec.finish('/tmp/a.mp4');
    await flush();
    expect(s.controller.isBusy()).toBe(false);
    s.rec.stopped = false;
    await s.controller.press();
    expect(s.controller.isBusy()).toBe(true);
    await s.advance(RECORD_MS);
    expect(s.rec.stopped).toBe(true);
  });
});
