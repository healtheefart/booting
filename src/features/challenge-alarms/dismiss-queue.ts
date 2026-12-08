import { z } from 'zod';

// [무시] 대기열(CHL-R22). [무시]는 앱을 열지 않고 서버에 그 회차의 무시를 남긴다.
// 오프라인 등으로 실패하면 회차 id(runId)만 기기에 남기고, 다음에 앱을 열 때(로그인한 동안) 다시 보낸다.
// 회차 id 말고는 남기지 않고, 로그·Sentry에도 남기지 않는다(src/lib/push/forget-queue.ts와 같은 방식).
// dismiss_challenge_alarm은 남의·없는·이미 멈춘 회차에 오류 없이 아무것도 하지 않으므로 늦게 보내도 안전하다.

export const DISMISS_QUEUE_STORAGE_KEY = 'booting.alarm-dismiss';
/** 대기열 상한. 넘으면 오래된 것부터 버린다(기기 저장소가 끝없이 늘지 않게) */
export const DISMISS_QUEUE_MAX = 20;

/** 기기 저장소 가운데 쓰는 부분(expo-secure-store와 같은 모양, 테스트에서 주입) */
export type DismissStore = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

const listSchema = z.array(z.string().uuid());

export function createDismissQueue(deps: { store: DismissStore; dismiss(runId: string): Promise<void> }) {
  const { store } = deps;
  const read = async (): Promise<string[]> => {
    const raw = await store.getItemAsync(DISMISS_QUEUE_STORAGE_KEY);
    if (raw === null) return [];
    try {
      const r = listSchema.safeParse(JSON.parse(raw));
      return r.success ? r.data : [];
    } catch {
      // 깨진 값은 빈 목록으로 본다(다음 쓰기가 덮는다)
      return [];
    }
  };
  const write = (list: string[]): Promise<void> =>
    list.length === 0
      ? store.deleteItemAsync(DISMISS_QUEUE_STORAGE_KEY)
      : store.setItemAsync(DISMISS_QUEUE_STORAGE_KEY, JSON.stringify(list));

  // 남기기·보내기를 한 줄로 세운다(겹치면 같은 목록을 두 번 읽고 써 회차가 빠질 수 있다)
  let tail: Promise<unknown> = Promise.resolve();
  const serial = (task: () => Promise<void>): Promise<void> => {
    const p = tail.then(task, task);
    tail = p.catch(() => undefined);
    return p.catch(() => undefined);
  };

  /** 목록 순서대로 보낸다. 성공한 것만 빼고, 실패하면 멈추고 다음 기회에 다시 한다 */
  const flushNow = async (): Promise<void> => {
    for (const runId of await read()) {
      try {
        await deps.dismiss(runId);
      } catch {
        return;
      }
      await write((await read()).filter((x) => x !== runId));
    }
  };

  return {
    /** [무시]: 먼저 기기에 남기고 보낸다. 남기지 못하면(저장소 오류) 한 번만 보내 본다 */
    dismiss: (runId: string): Promise<void> =>
      serial(async () => {
        try {
          const list = (await read()).filter((x) => x !== runId);
          list.push(runId);
          await write(list.slice(-DISMISS_QUEUE_MAX));
        } catch {
          await deps.dismiss(runId).catch(() => undefined);
          return;
        }
        await flushNow();
      }),
    /** 앱을 열 때·앞으로 올 때 남은 무시를 보낸다 */
    flush: (): Promise<void> => serial(flushNow),
  };
}

export type DismissQueue = ReturnType<typeof createDismissQueue>;
