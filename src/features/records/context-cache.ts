import type { QueryClient } from '@tanstack/react-query';

import { recordKeys } from './queryKeys';
import type { RecordContext } from './record-context';

// 오프라인 촬영 문맥(REC-R6, #75, ADR-0025): 챌린지 탭을 볼 때 참여 챌린지의 촬영 문맥을 미리 받고,
// 받은 문맥을 기기에 저장해 앱을 다시 켜도 네트워크 없이 찍을 수 있게 한다.
// - 저장 키에 사용자 id를 넣어 나누고, 로그아웃 때 모두 지운다(같은 폰의 다음 사용자에게 남지 않게).
// - 마지막으로 받은 뒤 24시간까지만 쓴다. 기록 제한의 최종 판정은 DB가 한다(REC-R7).

/** 기기 저장분과 메모리 캐시를 오프라인 촬영에 쓰는 기한: 마지막으로 받은 뒤 24시간 */
export const CONTEXT_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** 챌린지 탭 미리 받기는 이 시간 안에 받은 챌린지는 다시 받지 않는다(탭을 볼 때마다 요청하지 않게). */
export const PREFETCH_FRESH_MS = 5 * 60 * 1000;

const PREFIX = 'booting.record-context.';
const keyOf = (userId: string, challengeId: string) => `${PREFIX}${userId}.${challengeId}`;
const userPrefix = (userId: string) => `${PREFIX}${userId}.`;

/** AsyncStorage 중 쓰는 부분만(테스트에서 바꿔 끼운다). */
export type KeyValueStorage = {
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
  multiGet(keys: readonly string[]): Promise<readonly (readonly [string, string | null])[]>;
  multiRemove(keys: readonly string[]): Promise<void>;
};

export type StoredContext = { challengeId: string; context: RecordContext; savedAt: number };

export type ContextCache = {
  save(userId: string, challengeId: string, context: RecordContext): Promise<void>;
  remove(userId: string, challengeId: string): Promise<void>;
  /** 이 사용자의 24시간 안 저장분. 기한이 지났거나 깨진 것, 다른 사용자의 것은 지운다. */
  load(userId: string): Promise<StoredContext[]>;
  /** 로그아웃 정리: 모든 사용자의 저장분을 지운다. 그 전에 시작한 읽기는 끝나도 저장하지 않는다. */
  clearAll(): Promise<void>;
  /** clearAll을 부를 때마다 1씩 는다. 읽기 전후로 비교해 로그아웃 뒤에 끝난 읽기를 저장하지 않는다. */
  epoch(): number;
};

export const isContextExpired = (savedAt: number, now: number): boolean => now - savedAt > CONTEXT_CACHE_MAX_AGE_MS;

const parseStored = (raw: string | null): { context: RecordContext; savedAt: number } | null => {
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw) as { context?: unknown; savedAt?: unknown };
    if (typeof v.savedAt !== 'number' || typeof v.context !== 'object' || v.context === null) return null;
    return { context: v.context as RecordContext, savedAt: v.savedAt };
  } catch {
    return null;
  }
};

export function createContextCache(storage: KeyValueStorage, now: () => number = Date.now): ContextCache {
  let epoch = 0;
  return {
    epoch: () => epoch,
    save: (userId, challengeId, context) =>
      storage.setItem(keyOf(userId, challengeId), JSON.stringify({ context, savedAt: now() })),
    remove: (userId, challengeId) => storage.removeItem(keyOf(userId, challengeId)),
    async load(userId) {
      const keys = (await storage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
      const mine = keys.filter((k) => k.startsWith(userPrefix(userId)));
      const drop = keys.filter((k) => !k.startsWith(userPrefix(userId)));
      const out: StoredContext[] = [];
      const t = now();
      for (const [key, raw] of await storage.multiGet(mine)) {
        const v = parseStored(raw);
        if (v === null || isContextExpired(v.savedAt, t)) drop.push(key);
        else out.push({ challengeId: key.slice(userPrefix(userId).length), ...v });
      }
      if (drop.length > 0) await storage.multiRemove(drop);
      return out;
    },
    async clearAll() {
      epoch += 1;
      const keys = (await storage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
      if (keys.length > 0) await storage.multiRemove(keys);
    },
  };
}

export type ContextLoaderDeps = {
  cache: ContextCache;
  fetchContext(challengeId: string, userId: string): Promise<RecordContext | null>;
};

/** 서버에서 읽고 기기에 저장한다. 저장 실패는 읽은 결과에 영향을 주지 않는다. */
export async function loadAndStoreRecordContext(
  deps: ContextLoaderDeps,
  challengeId: string,
  userId: string,
): Promise<RecordContext | null> {
  const startedAt = deps.cache.epoch();
  const context = await deps.fetchContext(challengeId, userId);
  // 읽는 동안 로그아웃 정리(clearAll)가 지나갔으면 이전 사용자의 문맥을 다시 쓰지 않는다.
  if (deps.cache.epoch() !== startedAt) return context;
  try {
    if (context === null) await deps.cache.remove(userId, challengeId);
    else await deps.cache.save(userId, challengeId, context);
  } catch {
    // 기기 저장은 오프라인 대비일 뿐이다. 실패해도 지금 촬영은 막지 않는다.
  }
  return context;
}

const keepContextsForOffline = (client: QueryClient) =>
  client.setQueryDefaults([...recordKeys.all, 'context'], { gcTime: CONTEXT_CACHE_MAX_AGE_MS });

/** 챌린지 탭: 참여 챌린지의 촬영 문맥을 미리 받는다(최근 5분 안에 받은 것은 건너뜀). 실패는 무시한다. */
export async function prefetchRecordContexts(
  client: QueryClient,
  deps: ContextLoaderDeps,
  userId: string,
  challengeIds: readonly string[],
): Promise<void> {
  keepContextsForOffline(client);
  await Promise.all(
    challengeIds.map((challengeId) =>
      client.prefetchQuery({
        queryKey: recordKeys.context(challengeId, userId),
        queryFn: () => loadAndStoreRecordContext(deps, challengeId, userId),
        staleTime: PREFETCH_FRESH_MS,
      }),
    ),
  );
}

/** 로그인한 뒤 한 번: 기기 저장분을 쿼리 캐시에 되살린다. 이미 더 새로 받은 문맥은 덮어쓰지 않는다. */
export async function restoreRecordContexts(client: QueryClient, cache: ContextCache, userId: string): Promise<void> {
  keepContextsForOffline(client);
  for (const { challengeId, context, savedAt } of await cache.load(userId)) {
    const key = recordKeys.context(challengeId, userId);
    const current = client.getQueryState(key);
    if (current?.data !== undefined && current.dataUpdatedAt >= savedAt) continue;
    client.setQueryData(key, context, { updatedAt: savedAt });
  }
}
