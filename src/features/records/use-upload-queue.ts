import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { UploadJob } from '@/src/lib/upload-queue';
import { finishedChallenges } from './uploaded-jobs';
import { getUploadStore, removeJob, retryJob, setUploadUser, startUploadQueue } from './upload-queue-instance';

// 훅은 연결만 한다. 로직은 upload-queue-instance.ts와 queue-triggers.ts.

/** 로그인한 화면 묶음에 한 번 둔다. 앱 시작·앞으로 옴·네트워크 복구·타이머로 대기열을 처리한다. */
export function useUploadQueueRunner(userId: string | null): void {
  useEffect(() => {
    setUploadUser(userId);
    if (userId === null) return;
    const stop = startUploadQueue();
    return () => {
      stop();
      // 러너가 내려가면(로그아웃·세션 끝) 이전 사용자 작업을 더 올리지 않는다(AUTH-R9).
      setUploadUser(null);
    };
  }, [userId]);
}

/** 대기열 작업("올리는 중", 멈춤, 거부). 챌린지 id를 주면 그 챌린지 것만. */
export function useUploadJobs(userId: string | null, challengeId?: string): UploadJob[] {
  const store = getUploadStore();
  const jobs = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  // 다른 사용자가 만든 작업은 보이지 않고 기록 제한 계산에도 들어가지 않는다(AUTH-R9).
  return useMemo(
    () => jobs.filter((j) => j.userId === userId && (challengeId === undefined || j.challengeId === challengeId)),
    [jobs, userId, challengeId],
  );
}

export function useUploadJobActions(): { retry(id: string): Promise<void>; remove(id: string): Promise<void> } {
  const retry = useCallback((id: string) => retryJob(id), []);
  const remove = useCallback((id: string) => removeJob(id), []);
  return useMemo(() => ({ retry, remove }), [retry, remove]);
}

/**
 * 대기열 기록이 서버에 올라갈 때마다 그 챌린지 id들로 `onUploaded`를 부른다(진행률·챌린지 탭 새로 읽기용).
 * `onUploaded`는 `useCallback`으로 고정해서 넘긴다(바뀌면 다시 구독한다).
 */
export function useOnRecordsUploaded(onUploaded: (challengeIds: string[]) => void): void {
  const store = getUploadStore();
  useEffect(() => {
    let prev = store.getSnapshot();
    return store.subscribe(() => {
      const next = store.getSnapshot();
      const ids = finishedChallenges(prev, next);
      prev = next;
      if (ids.length > 0) onUploaded(ids);
    });
  }, [store, onUploaded]);
}
