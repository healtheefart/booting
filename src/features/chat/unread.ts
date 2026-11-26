// 안 읽은 수 배지와 읽음 갱신 쓰로틀(CHAT-R12).

/** 0 이하면 빈 문자열(배지 없음), 1~99는 숫자, 100 이상은 '99+' */
export function formatUnread(n: number): string {
  if (n <= 0) return '';
  return n > 99 ? '99+' : String(n);
}

export const READ_THROTTLE_MS = 5000;

/**
 * 채팅을 보는 동안 `mark_read`를 최대 intervalMs에 1번만 부른다.
 * 처음 touch는 바로 부르고, 그 뒤 intervalMs 안의 touch는 모아서 intervalMs가 지난 때 1번 부른다.
 * 화면을 떠날 때 `flush()`로 밀린 1번을 바로 보낸다. 실패하면 밀린 것으로 남겨 다음 touch·flush에서 다시 보낸다.
 */
export function createReadThrottle(
  markRead: () => Promise<void>,
  now: () => number,
  intervalMs = READ_THROTTLE_MS,
): { touch(): void; flush(): Promise<void> } {
  let last = -Infinity;
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const run = (): Promise<void> => {
    pending = false;
    last = now();
    return markRead().catch(() => {
      // 읽음 갱신은 다음 touch·flush에서 다시 보내면 된다
      pending = true;
    });
  };

  const fire = () => {
    timer = null;
    if (pending) void run();
  };

  return {
    touch() {
      const elapsed = now() - last;
      if (elapsed >= intervalMs && !timer) {
        void run();
        return;
      }
      pending = true;
      if (!timer) timer = setTimeout(fire, Math.max(0, intervalMs - elapsed));
    },
    async flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (pending) await run();
    },
  };
}

/**
 * 화면 포커스가 있을 때만 읽음 갱신을 하게 감싼다(CHAT-R12). 채팅 위에 다른 화면이 열려 있으면 새 메시지가 와도 읽음으로 보지 않는다.
 * `focus()`는 바로 한 번 갱신하고, `blur()`는 밀린 것을 보낸 뒤 그 뒤의 `touch()`를 무시한다.
 */
export function createFocusedRead(throttle: { touch(): void; flush(): Promise<void> }): {
  focus(): void;
  blur(): Promise<void>;
  touch(): void;
} {
  let focused = false;
  return {
    focus() {
      focused = true;
      throttle.touch();
    },
    blur() {
      focused = false;
      return throttle.flush();
    },
    touch() {
      if (focused) throttle.touch();
    },
  };
}
