import { armWakeTimer, nextWakeAt } from './wake-time';

// 2026-11-25 KST 12:00 (day_key 2026-11-25). 다음 하루 경계는 2026-11-26 KST 04:00 = 2026-11-25T19:00Z
const NOW = new Date('2026-11-25T03:00:00Z');
const NEXT_BOUNDARY = Date.parse('2026-11-25T19:00:00Z');

describe('nextWakeAt', () => {
  it('CTAB-R4: 풀릴 시각이 없으면 다음 하루 경계(KST 04:00)에 깬다', () => {
    expect(nextWakeAt(NOW, [])).toBe(NEXT_BOUNDARY);
    expect(nextWakeAt(NOW, [null, undefined])).toBe(NEXT_BOUNDARY);
  });

  it('REC-R7: 기록 제한이 풀리는 시각이 더 이르면 그 시각에 깬다', () => {
    const at = new Date('2026-11-25T05:00:00Z');
    expect(nextWakeAt(NOW, [new Date('2026-11-25T08:00:00Z'), at, null])).toBe(at.getTime());
  });

  it('REC-R7: 이미 지난 시각이나 지금은 무시한다', () => {
    expect(nextWakeAt(NOW, [new Date('2026-11-25T02:00:00Z'), NOW])).toBe(NEXT_BOUNDARY);
  });

  it('CTAB-R4: 새벽 3:59(KST)이면 1분 뒤 04:00 경계에 깬다', () => {
    const now = new Date('2026-11-25T18:59:00Z'); // KST 11/26 03:59, day_key 11/25
    expect(nextWakeAt(now, [])).toBe(NEXT_BOUNDARY);
  });
});

describe('armWakeTimer', () => {
  const timers = () => {
    const set = jest.fn((_fn: () => void, _ms: number) => 7 as unknown);
    const clear = jest.fn((_h: unknown) => undefined);
    return { set, clear };
  };

  it('CTAB-R4: 깰 시각까지 남은 시간으로 타이머 하나를 걸고, 해제하면 지운다', () => {
    const t = timers();
    const onWake = jest.fn();
    const stop = armWakeTimer({ wakeAt: 5_000, now: () => 1_000, setTimer: t.set, clearTimer: t.clear, onWake });
    expect(t.set).toHaveBeenCalledTimes(1);
    expect(t.set.mock.calls[0]?.[1]).toBeGreaterThanOrEqual(4_000);
    stop();
    expect(t.clear).toHaveBeenCalledWith(7);
    expect(onWake).not.toHaveBeenCalled();
  });

  it('CTAB-R4: 타이머가 울리면 onWake를 부른다', () => {
    const t = timers();
    const onWake = jest.fn();
    armWakeTimer({ wakeAt: 5_000, now: () => 1_000, setTimer: t.set, clearTimer: t.clear, onWake });
    t.set.mock.calls[0]?.[0]();
    expect(onWake).toHaveBeenCalledTimes(1);
  });

  it('CTAB-R4: 깰 시각이 없으면 타이머를 걸지 않는다', () => {
    const t = timers();
    const stop = armWakeTimer({
      wakeAt: null,
      now: () => 1_000,
      setTimer: t.set,
      clearTimer: t.clear,
      onWake: jest.fn(),
    });
    expect(t.set).not.toHaveBeenCalled();
    stop();
    expect(t.clear).not.toHaveBeenCalled();
  });

  it('CTAB-R4: 이미 지난 시각이면 바로(0ms 근처) 깬다', () => {
    const t = timers();
    armWakeTimer({ wakeAt: 500, now: () => 1_000, setTimer: t.set, clearTimer: t.clear, onWake: jest.fn() });
    expect(t.set.mock.calls[0]?.[1]).toBeLessThan(1_000);
    expect(t.set.mock.calls[0]?.[1]).toBeGreaterThanOrEqual(0);
  });
});
