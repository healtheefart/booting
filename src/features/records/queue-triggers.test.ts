import { startQueueTriggers, type TriggerDeps } from './queue-triggers';

function setup(
  opts: { state?: string; wake?: number | null; wakeAfterProcess?: number | null; online?: boolean } = {},
) {
  let online = opts.online ?? true;
  let now = 1_000_000;
  let wake: number | null = opts.wake ?? null;
  const timers = new Map<number, { at: number; fn: () => void }>();
  let nextId = 1;
  let appListener: (s: string) => void = () => undefined;
  let jobsListener: () => void = () => undefined;
  let recovered: () => void = () => undefined;
  const removeApp = jest.fn();
  const stopNet = jest.fn();
  const unsubJobs = jest.fn();
  const process = jest.fn(async () => {
    if (opts.wakeAfterProcess !== undefined) wake = opts.wakeAfterProcess;
  });
  const onError = jest.fn();
  const deps: TriggerDeps = {
    isOnline: () => online,
    process,
    nextWakeAt: () => wake,
    subscribeJobs: (fn) => {
      jobsListener = fn;
      return unsubJobs;
    },
    appState: {
      currentState: opts.state ?? 'active',
      addEventListener: (_t, l) => {
        appListener = l;
        return { remove: removeApp };
      },
    },
    connectivity: {
      start: (r) => {
        recovered = r;
        return stopNet;
      },
    },
    now: () => now,
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimer: (h) => {
      timers.delete(h as number);
    },
    onError,
  };
  const stop = startQueueTriggers(deps);
  return {
    stop,
    process,
    onError,
    timers,
    setWake: (w: number | null) => {
      wake = w;
    },
    setOnline: (v: boolean) => {
      online = v;
    },
    emitApp: (s: string) => appListener(s),
    emitJobs: () => jobsListener(),
    recover: () => recovered(),
    advance: (ms: number) => {
      now += ms;
      for (const [id, t] of [...timers]) {
        if (t.at <= now) {
          timers.delete(id);
          t.fn();
        }
      }
    },
    removeApp,
    stopNet,
    unsubJobs,
  };
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('startQueueTriggers', () => {
  it('REC-R14: 오프라인이고 기한이 지난 작업이 있으면 처리한 뒤 0ms 타이머를 다시 걸지 않는다', async () => {
    const s = setup({ online: false, wake: 900_000 });
    await flush();
    expect(s.process).toHaveBeenCalledTimes(1);
    expect(s.timers.size).toBe(0);
    s.emitJobs();
    expect(s.timers.size).toBe(0);
  });

  it('REC-R14: 오프라인에서는 타이머를 걸지 않고, 네트워크가 돌아오면 처리해 이어 간다', async () => {
    const s = setup({ online: false, wake: 1_005_000 });
    s.emitJobs();
    expect(s.timers.size).toBe(0);
    s.setOnline(true);
    s.recover();
    await flush();
    expect(s.process).toHaveBeenCalledTimes(2);
    expect(s.timers.size).toBe(1);
  });

  it('REC-R14: 온라인이어도 처리 직후 이미 기한이 지난 시각으로는 타이머를 다시 걸지 않는다(반복 방지)', async () => {
    const s = setup({ wake: 900_000 });
    await flush();
    expect(s.timers.size).toBe(0);
  });

  it('AUTH-R9: 다른 사용자 작업의 nextAttemptAt은 큐가 nextWakeAt에서 빼므로 타이머가 걸리지 않는다', async () => {
    const s = setup({ wake: null });
    await flush();
    s.emitJobs();
    expect(s.timers.size).toBe(0);
  });

  it('REC-R14: 앱을 새로 켠 직후 처리가 끝나면(저장 알림이 없어도) 미뤄 둔 작업의 타이머를 건다', async () => {
    const s = setup({ wake: null, wakeAfterProcess: 1_003_000 });
    expect(s.timers.size).toBe(0);
    await flush();
    expect(s.timers.size).toBe(1);
    s.advance(3000);
    expect(s.process).toHaveBeenCalledTimes(2);
  });

  it('REC-R14: 처리가 실패해도 처리 뒤에 타이머를 다시 건다', async () => {
    const s = setup({ wake: 1_003_000 });
    s.process.mockRejectedValueOnce(new Error('disk'));
    s.recover();
    await flush();
    expect(s.onError).toHaveBeenCalledTimes(1);
    expect(s.timers.size).toBe(1);
  });

  it('REC-R14: 해제한 뒤 늦게 끝난 처리는 타이머를 다시 걸지 않는다', async () => {
    const s = setup({ wake: null, wakeAfterProcess: 1_003_000 });
    s.stop();
    await flush();
    expect(s.timers.size).toBe(0);
  });

  it('REC-R14: 앞으로 돌아와 처리한 뒤에도 타이머를 건다', async () => {
    const s = setup({ state: 'background', wakeAfterProcess: 1_004_000 });
    s.emitApp('active');
    await flush();
    expect(s.timers.size).toBe(1);
  });

  it('REC-R6: 앱이 앞에 있는 채로 시작하면 대기열을 바로 처리한다', () => {
    const s = setup();
    expect(s.process).toHaveBeenCalledTimes(1);
  });

  it('REC-R14: 백그라운드에서 시작하면 앞으로 올 때까지 처리하지 않는다', () => {
    const s = setup({ state: 'background' });
    expect(s.process).not.toHaveBeenCalled();
    s.emitApp('active');
    expect(s.process).toHaveBeenCalledTimes(1);
  });

  it('REC-R14: 앱이 앞으로 올 때마다 처리한다', () => {
    const s = setup();
    s.emitApp('background');
    s.emitApp('active');
    expect(s.process).toHaveBeenCalledTimes(2);
  });

  it('REC-R14: 네트워크가 돌아오면 처리한다', () => {
    const s = setup();
    s.recover();
    expect(s.process).toHaveBeenCalledTimes(2);
  });

  it('REC-R14: 미뤄 둔 작업은 nextWakeAt 시각에 타이머로 처리한다', () => {
    const s = setup({ wake: 1_005_000 });
    s.emitJobs();
    expect(s.timers.size).toBe(1);
    s.advance(4999);
    expect(s.process).toHaveBeenCalledTimes(1);
    s.advance(1);
    expect(s.process).toHaveBeenCalledTimes(2);
    expect(s.timers.size).toBe(0);
  });

  it('REC-R14: 이미 지난 시각이면 바로(0ms) 처리한다', () => {
    const s = setup({ wake: 900_000 });
    s.emitJobs();
    s.advance(0);
    expect(s.process).toHaveBeenCalledTimes(2);
  });

  it('REC-R14: 작업 목록이 바뀌면 타이머를 다시 건다', () => {
    const s = setup({ wake: 1_010_000 });
    s.emitJobs();
    s.setWake(1_002_000);
    s.emitJobs();
    expect(s.timers.size).toBe(1);
    s.advance(2000);
    expect(s.process).toHaveBeenCalledTimes(2);
  });

  it('REC-R14: 미뤄 둔 작업이 없으면 타이머를 걸지 않는다', () => {
    const s = setup({ wake: null });
    s.emitJobs();
    expect(s.timers.size).toBe(0);
  });

  it('REC-R14: 백그라운드에서는 타이머를 걸지 않고 걸려 있던 것도 지운다(백그라운드 업로드 없음)', () => {
    const s = setup({ wake: 1_010_000 });
    s.emitJobs();
    expect(s.timers.size).toBe(1);
    s.emitApp('background');
    expect(s.timers.size).toBe(0);
    s.emitJobs();
    expect(s.timers.size).toBe(0);
  });

  it('REC-R14: 앞으로 돌아오면 처리하고 타이머도 다시 건다', () => {
    const s = setup({ wake: 1_010_000, state: 'background' });
    s.emitApp('active');
    expect(s.timers.size).toBe(1);
  });

  it('REC-R14: 처리가 실패하면 onError로 알리고 앱은 멈추지 않는다', async () => {
    const s = setup();
    s.process.mockRejectedValueOnce(new Error('disk'));
    s.recover();
    await Promise.resolve();
    await Promise.resolve();
    expect(s.onError).toHaveBeenCalledTimes(1);
  });

  it('REC-R14: 해제하면 모든 구독과 타이머를 끊는다', () => {
    const s = setup({ wake: 1_010_000 });
    s.emitJobs();
    s.stop();
    expect(s.removeApp).toHaveBeenCalled();
    expect(s.stopNet).toHaveBeenCalled();
    expect(s.unsubJobs).toHaveBeenCalled();
    expect(s.timers.size).toBe(0);
  });
});
