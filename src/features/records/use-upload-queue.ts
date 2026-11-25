import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { UploadJob } from '@/src/lib/upload-queue';
import { getUploadStore, removeJob, retryJob, startUploadQueue } from './upload-queue-instance';

// 훅은 연결만 한다. 로직은 upload-queue-instance.ts와 queue-triggers.ts.

/** 로그인한 화면 묶음에 한 번 둔다. 앱 시작·앞으로 옴·네트워크 복구·타이머로 대기열을 처리한다. */
export function useUploadQueueRunner(): void {
  useEffect(() => startUploadQueue(), []);
}

/** 대기열 작업("올리는 중", 멈춤, 거부). 챌린지 id를 주면 그 챌린지 것만. */
export function useUploadJobs(challengeId?: string): UploadJob[] {
  const store = getUploadStore();
  const jobs = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return useMemo(
    () => (challengeId === undefined ? jobs : jobs.filter((j) => j.challengeId === challengeId)),
    [jobs, challengeId],
  );
}

export function useUploadJobActions(): { retry(id: string): Promise<void>; remove(id: string): Promise<void> } {
  const retry = useCallback((id: string) => retryJob(id), []);
  const remove = useCallback((id: string) => removeJob(id), []);
  return useMemo(() => ({ retry, remove }), [retry, remove]);
}
