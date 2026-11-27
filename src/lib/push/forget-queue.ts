import { z } from 'zod';

import type { KeyValueStore, StoredPushToken } from './token-store';

// 오프라인 로그아웃 뒤 푸시 토큰 다시 지우기(AUTH-R9, #103, ADR-0026).
// 로그아웃 때 push_tokens 삭제가 실패하면 (사용자, 토큰)을 보안 저장소의 '지울 목록'에 남기고,
// 다음에 앱을 열 때 forget_push_token(로그인 없이 부름)으로 지운다. 토큰은 로그·Sentry에 남기지 않는다.

export const FORGET_TOKENS_STORAGE_KEY = 'booting.push-token-forget';
/** 목록 상한. 넘으면 오래된 것부터 버린다(기기 저장소가 끝없이 늘지 않게) */
export const FORGET_TOKENS_MAX = 10;

const listSchema = z.array(z.object({ userId: z.string(), token: z.string() }));

export function createForgetQueue(store: KeyValueStore) {
  const read = async (): Promise<StoredPushToken[]> => {
    const raw = await store.getItemAsync(FORGET_TOKENS_STORAGE_KEY);
    if (raw === null) return [];
    try {
      const r = listSchema.safeParse(JSON.parse(raw));
      return r.success ? r.data : [];
    } catch {
      return [];
    }
  };
  const write = (list: StoredPushToken[]): Promise<void> =>
    list.length === 0
      ? store.deleteItemAsync(FORGET_TOKENS_STORAGE_KEY)
      : store.setItemAsync(FORGET_TOKENS_STORAGE_KEY, JSON.stringify(list));
  return {
    read,
    /** 같은 토큰이 있으면 새 값으로 바꿔 맨 뒤에 둔다 */
    async add(e: StoredPushToken): Promise<void> {
      const list = (await read()).filter((x) => x.token !== e.token);
      list.push({ userId: e.userId, token: e.token });
      await write(list.slice(-FORGET_TOKENS_MAX));
    },
    async remove(token: string): Promise<void> {
      const list = await read();
      const next = list.filter((x) => x.token !== token);
      if (next.length !== list.length) await write(next);
    },
  };
}

export type ForgetQueue = ReturnType<typeof createForgetQueue>;

/**
 * 지울 목록 처리. 남기기·flush·등록을 한 줄로 세워 서로 겹치지 않게 한다.
 * 겹치면 같은 사용자가 다시 로그인해 등록한 토큰을 뒤늦은 flush가 지울 수 있다.
 */
export function createTokenCleanup(deps: { queue: ForgetQueue; forget(e: StoredPushToken): Promise<void> }) {
  let tail: Promise<unknown> = Promise.resolve();
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const p = tail.then(task, task);
    tail = p.catch(() => undefined);
    return p;
  };
  return {
    remember: (e: StoredPushToken): Promise<void> => serial(() => deps.queue.add(e)),
    /** 목록 순서대로 지운다. 성공한 것만 빼고, 실패하면(오프라인 등) 멈추고 다음 기회에 다시 한다 */
    flush: (): Promise<void> =>
      serial(async () => {
        for (const e of await deps.queue.read()) {
          try {
            await deps.forget(e);
          } catch {
            return;
          }
          await deps.queue.remove(e.token);
        }
      }),
    /** 이 토큰을 등록하기 직전: 등록이 소유자를 정하므로 지울 목록에서 빼고 등록한다 */
    beforeRegister: <T>(token: string, register: () => Promise<T>): Promise<T> =>
      serial(async () => {
        await deps.queue.remove(token);
        return register();
      }),
  };
}

export type TokenCleanup = ReturnType<typeof createTokenCleanup>;
