import { createRetryOnce } from './retry-once';

// 플레이어 두 칸(A·B)의 상태와 오류 판단(REEL-R3, R10, R13). 화면(ReelPlayer)은 이 결과대로 플레이어를 움직이기만 한다.
// - 칸마다 "불러 둔 클립 번호"를 기억한다.
// - 비활성 칸(미리 불러 둔 칸)의 오류는 그 칸을 비워서, 차례가 왔을 때 다시 부르게 한다.
// - 활성 칸의 오류는 클립마다 한 번 재발급, 그다음은 건너뛰기. 재발급 중에 또 온 오류는 기다린다.

export type ErrorAction = 'ignore' | 'resign' | 'skip';

export function createSlotTracker() {
  const loaded: (number | null)[] = [null, null];
  const retry = createRetryOnce();
  let resigning: number | null = null;

  return {
    needsLoad: (slot: number, index: number): boolean => loaded[slot] !== index,
    isLoaded: (slot: number, index: number): boolean => loaded[slot] === index,
    slotOf: (index: number): number => loaded.indexOf(index),
    markLoaded(slot: number, index: number): void {
      loaded[slot] = index;
    },
    clear(slot: number): void {
      loaded[slot] = null;
    },
    /** `activeIndex`는 지금 재생 중인 클립 번호(재생 단계가 아니면 null) */
    onError(slot: number, activeSlot: number, activeIndex: number | null): ErrorAction {
      if (slot !== activeSlot) {
        loaded[slot] = null;
        return 'ignore';
      }
      if (activeIndex === null || resigning === activeIndex) return 'ignore';
      const action = retry.onError(activeIndex);
      if (action === 'resign') resigning = activeIndex;
      return action;
    },
    endResign(): void {
      resigning = null;
    },
    reset(): void {
      retry.reset();
      resigning = null;
    },
  };
}
