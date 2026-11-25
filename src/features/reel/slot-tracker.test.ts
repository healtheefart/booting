import { createSlotTracker } from './slot-tracker';

describe('createSlotTracker', () => {
  it('REEL-R3: 칸에 불러 둔 클립을 기억하고 같은 클립은 다시 부르지 않는다', () => {
    const t = createSlotTracker();
    expect(t.needsLoad(1, 3)).toBe(true);
    t.markLoaded(1, 3);
    expect(t.needsLoad(1, 3)).toBe(false);
    expect(t.slotOf(3)).toBe(1);
    expect(t.slotOf(4)).toBe(-1);
    expect(t.isLoaded(1, 3)).toBe(true);
  });

  it('REEL-R10: 미리 불러 둔(비활성) 칸의 오류는 무시하지 않고 칸을 비워 활성화 때 다시 부르게 한다', () => {
    const t = createSlotTracker();
    t.markLoaded(1, 3);
    expect(t.onError(1, 0, 2)).toBe('ignore');
    expect(t.needsLoad(1, 3)).toBe(true);
    expect(t.isLoaded(1, 3)).toBe(false);
  });

  it('REEL-R13: 활성 칸의 첫 오류는 재발급, 다음 오류는 건너뛰기', () => {
    const t = createSlotTracker();
    t.markLoaded(0, 2);
    expect(t.onError(0, 0, 2)).toBe('resign');
    t.endResign();
    expect(t.onError(0, 0, 2)).toBe('skip');
  });

  it('REEL-R13: 재발급이 끝나기 전에 같은 클립의 오류가 또 와도 건너뛰지 않고 기다린다', () => {
    const t = createSlotTracker();
    expect(t.onError(0, 0, 2)).toBe('resign');
    expect(t.onError(0, 0, 2)).toBe('ignore');
    t.endResign();
    expect(t.onError(0, 0, 2)).toBe('skip');
  });

  it('REEL-R10: 재생할 클립이 없는 상태의 오류는 무시한다', () => {
    const t = createSlotTracker();
    expect(t.onError(0, 0, null)).toBe('ignore');
  });

  it('REEL-R10: 칸을 비우면(clear) 다시 불러야 한다', () => {
    const t = createSlotTracker();
    t.markLoaded(0, 1);
    t.clear(0);
    expect(t.needsLoad(0, 1)).toBe(true);
  });

  it('REEL-R3: 다시 보기(reset)는 재시도 기록과 재발급 표시를 지운다', () => {
    const t = createSlotTracker();
    t.onError(0, 0, 0);
    t.reset();
    expect(t.onError(0, 0, 0)).toBe('resign');
  });
});
