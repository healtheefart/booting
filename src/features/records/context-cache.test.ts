import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';

import {
  CONTEXT_CACHE_MAX_AGE_MS,
  createContextCache,
  isContextExpired,
  loadAndStoreRecordContext,
  prefetchRecordContexts,
  restoreRecordContexts,
} from './context-cache';
import { recordKeys } from './queryKeys';
import type { RecordContext } from './record-context';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const ctxOf = (challengeId: string): RecordContext => ({
  challengeId,
  groupId: 'g1',
  title: '헬스 30일',
  icon: null,
  fields: [],
  nonNegativeKey: undefined,
  recordLimit: { mode: 'per_day', value: 1 },
  myRecords: [{ id: 'r1', captured_at: '2026-11-27T01:00:00Z', day_key: '2026-11-27' }],
});

const T0 = Date.UTC(2026, 10, 27, 3, 0, 0);
let now = T0;
const cache = createContextCache(AsyncStorage, () => now);
const clients: QueryClient[] = [];
const newClient = () => {
  const c = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(c);
  return c;
};

beforeEach(async () => {
  now = T0;
  await AsyncStorage.clear();
});

// gcTime(24시간) 타이머가 Jest를 붙잡지 않게 쿼리 캐시를 비운다.
afterEach(() => {
  for (const c of clients.splice(0)) c.clear();
});

describe('촬영 문맥 미리 받기와 기기 저장', () => {
  it('REC-R6: 촬영 화면을 연 적 없어도 오프라인에서 촬영 문맥이 있음', async () => {
    // 챌린지 탭을 볼 때 미리 받아 기기에 저장한다.
    const fetchContext = jest.fn(async (challengeId: string) => ctxOf(challengeId));
    await prefetchRecordContexts(newClient(), { cache, fetchContext }, 'u1', ['c1', 'c2']);
    expect(fetchContext).toHaveBeenCalledTimes(2);

    // 앱을 껐다 켜면(새 쿼리 캐시) 네트워크 없이 기기 저장분을 되살린다.
    now = T0 + 60 * 60 * 1000;
    const restarted = newClient();
    await restoreRecordContexts(restarted, cache, 'u1');
    expect(restarted.getQueryData(recordKeys.context('c1', 'u1'))).toEqual(ctxOf('c1'));
    expect(restarted.getQueryData(recordKeys.context('c2', 'u1'))).toEqual(ctxOf('c2'));
    // 받은 시각을 그대로 남겨 화면이 연 순간 다시 읽게 한다(기록 제한 안내가 낡지 않게).
    expect(restarted.getQueryState(recordKeys.context('c1', 'u1'))?.dataUpdatedAt).toBe(T0);
  });

  it('REC-R6: 기기에 저장한 촬영 문맥은 받은 지 24시간이 지나면 쓰지 않고 지움', async () => {
    await cache.save('u1', 'c1', ctxOf('c1'));
    now = T0 + CONTEXT_CACHE_MAX_AGE_MS + 1;
    const client = newClient();
    await restoreRecordContexts(client, cache, 'u1');
    expect(client.getQueryData(recordKeys.context('c1', 'u1'))).toBeUndefined();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('REC-R6: 메모리에 남은 촬영 문맥도 받은 지 24시간이 지나면 만료로 봄', () => {
    expect(isContextExpired(T0, T0 + CONTEXT_CACHE_MAX_AGE_MS)).toBe(false);
    expect(isContextExpired(T0, T0 + CONTEXT_CACHE_MAX_AGE_MS + 1)).toBe(true);
  });

  it('REC-R6: 기기 저장 키는 사용자별이라 다른 사용자에게 되살리지 않고, 이전 사용자 것은 지움', async () => {
    await cache.save('u1', 'c1', ctxOf('c1'));
    const client = newClient();
    await restoreRecordContexts(client, cache, 'u2');
    expect(client.getQueryData(recordKeys.context('c1', 'u2'))).toBeUndefined();
    expect(client.getQueryData(recordKeys.context('c1', 'u1'))).toBeUndefined();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('REC-R6: 로그아웃하면 기기에 저장한 촬영 문맥을 지움', async () => {
    await cache.save('u1', 'c1', ctxOf('c1'));
    await cache.save('u1', 'c2', ctxOf('c2'));
    await AsyncStorage.setItem('booting.camera-prefs', '{"position":"front"}');
    await cache.clearAll();
    expect(await AsyncStorage.getAllKeys()).toEqual(['booting.camera-prefs']);
  });

  it('REC-R6: 새로 받은 문맥이 있으면 늦게 끝난 되살리기가 덮어쓰지 않음', async () => {
    await cache.save('u1', 'c1', ctxOf('c1'));
    const client = newClient();
    const fresh = { ...ctxOf('c1'), title: '새 제목' };
    client.setQueryData(recordKeys.context('c1', 'u1'), fresh, { updatedAt: T0 + 1000 });
    await restoreRecordContexts(client, cache, 'u1');
    expect(client.getQueryData(recordKeys.context('c1', 'u1'))).toEqual(fresh);
  });

  it('REC-R6: 로그아웃 정리 전에 시작한 읽기가 늦게 끝나도 기기에 다시 저장하지 않음', async () => {
    let finish: (v: RecordContext) => void = () => undefined;
    const fetchContext = () => new Promise<RecordContext>((resolve) => (finish = resolve));
    const pending = loadAndStoreRecordContext({ cache, fetchContext }, 'c1', 'u1');
    await cache.clearAll();
    finish(ctxOf('c1'));
    await pending;
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('REC-R6: 참여자가 아니게 되면(null) 기기 저장분을 지움', async () => {
    await cache.save('u1', 'c1', ctxOf('c1'));
    const result = await loadAndStoreRecordContext({ cache, fetchContext: async () => null }, 'c1', 'u1');
    expect(result).toBeNull();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('REC-R6: 기기 저장이 실패해도 읽은 문맥은 그대로 돌려줌', async () => {
    const broken = { ...cache, save: jest.fn(async () => Promise.reject(new Error('disk full'))) };
    const result = await loadAndStoreRecordContext(
      { cache: broken, fetchContext: async () => ctxOf('c1') },
      'c1',
      'u1',
    );
    expect(result).toEqual(ctxOf('c1'));
  });

  it('REC-R6: 깨진 저장분은 건너뛰고 지움', async () => {
    await AsyncStorage.setItem('booting.record-context.u1.c1', '{not json');
    await AsyncStorage.setItem('booting.record-context.u1.c2', JSON.stringify({ savedAt: 'x' }));
    const client = newClient();
    await restoreRecordContexts(client, cache, 'u1');
    expect(client.getQueryData(recordKeys.context('c1', 'u1'))).toBeUndefined();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('REC-R6: 미리 받기는 최근 5분 안에 받은 챌린지는 다시 받지 않음(요청 수 절약)', async () => {
    const client = newClient();
    const fetchContext = jest.fn(async (challengeId: string) => ctxOf(challengeId));
    await prefetchRecordContexts(client, { cache, fetchContext }, 'u1', ['c1']);
    await prefetchRecordContexts(client, { cache, fetchContext }, 'u1', ['c1']);
    expect(fetchContext).toHaveBeenCalledTimes(1);
  });
});
