import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { getSupabase } from '@/src/lib/supabase';

import {
  createContextCache,
  prefetchRecordContexts,
  restoreRecordContexts,
  type ContextLoaderDeps,
} from './context-cache';
import { pruneLastValues } from './last-values-instance';
import { fetchRecordContext } from './record-context';

// 기기 저장소(AsyncStorage)와 Supabase를 context-cache.ts에 이어 주는 연결부(REC-R6, #75). 판단은 context-cache.ts.
const cache = createContextCache(AsyncStorage);

export const recordContextLoader: ContextLoaderDeps = {
  cache,
  fetchContext: (challengeId, userId) => fetchRecordContext(getSupabase(), challengeId, userId),
};

/** 로그아웃 정리: 기기에 저장한 촬영 문맥을 모두 지운다(REC-R6). */
export const clearRecordContextCache = (): Promise<void> => cache.clearAll();

/** 로그인한 사용자가 정해지면 기기 저장분을 쿼리 캐시에 되살린다(다른 사용자의 저장분은 지운다). */
export function useRestoreRecordContexts(userId: string | null): void {
  const client = useQueryClient();
  useEffect(() => {
    if (userId === null) return;
    void restoreRecordContexts(client, cache, userId).catch(() => undefined);
  }, [client, userId]);
}

/**
 * 챌린지 탭: 참여 챌린지의 촬영 문맥을 미리 받아 기기에 저장한다. 실패는 무시한다(촬영 화면이 다시 읽음).
 * `refreshedAt`(카드 목록을 다시 읽은 시각)이 바뀔 때도 다시 돈다. 앱이 앞으로 와 카드를 다시 읽으면 문맥도
 * 새로 받아 24시간 기한이 이어진다. 5분 안에 받은 것은 건너뛴다(`PREFETCH_FRESH_MS`).
 */
export function usePrefetchRecordContexts(
  userId: string | null,
  challengeIds: readonly string[],
  refreshedAt: number,
): void {
  const client = useQueryClient();
  const ids = challengeIds.join(',');
  useEffect(() => {
    if (userId === null || ids === '') return;
    void prefetchRecordContexts(client, recordContextLoader, userId, ids.split(',')).catch(() => undefined);
  }, [client, userId, ids, refreshedAt]);
  // 목록을 받은 뒤(refreshedAt > 0)에는 목록에서 빠진(끝난·나간) 챌린지의 지난 입력값을 지운다(REC-R19).
  // 목록이 비었으면(참여 챌린지가 모두 끝남) 이 사용자의 지난 입력값을 모두 지운다. 실패는 무시한다.
  useEffect(() => {
    if (userId === null || refreshedAt === 0) return;
    void pruneLastValues(userId, ids === '' ? [] : ids.split(',')).catch(() => undefined);
  }, [userId, ids, refreshedAt]);
}
