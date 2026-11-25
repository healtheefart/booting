import { useEffect, useState } from 'react';

import { armWakeTimer } from './wake-time';

/**
 * `wakeAt`(ms)에 화면을 한 번 다시 그리게 한다. 다시 그린 뒤 화면이 새 `wakeAt`을 계산하면 타이머를 다시 건다.
 * 폴링(setInterval)은 하지 않고, 언마운트하면 타이머를 지운다(core-beliefs 10).
 */
export function useRerenderAt(wakeAt: number | null): void {
  const [tick, setTick] = useState(0);
  useEffect(
    () =>
      armWakeTimer({
        wakeAt,
        now: Date.now,
        setTimer: (fn, ms) => setTimeout(fn, ms),
        clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
        onWake: () => setTick((n) => n + 1),
      }),
    [wakeAt, tick],
  );
}
