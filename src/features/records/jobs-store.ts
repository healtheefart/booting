import type { UploadJob, UploadQueue } from '@/src/lib/upload-queue';

// 대기열 작업 목록을 React가 읽는 외부 저장소로 감싼다("올리는 중" 표시, REC-R6, R14).
// `queue.jobs()`는 부를 때마다 새 배열을 돌려주므로, 스냅샷을 들고 있다가 바뀔 때만 교체한다.
// 대기열은 불러오기만 한 때(오프라인 시작 등)에는 알리지 않으므로, 처리 뒤에 `refresh()`를 부른다.

export type JobsStore = {
  subscribe(fn: () => void): () => void;
  getSnapshot(): UploadJob[];
  refresh(): void;
  forChallenge(challengeId: string): UploadJob[];
};

export function createJobsStore(queue: Pick<UploadQueue, 'jobs' | 'subscribe'>): JobsStore {
  let snapshot: UploadJob[] = [];
  const listeners = new Set<() => void>();
  const set = (jobs: UploadJob[]) => {
    snapshot = jobs;
    listeners.forEach((fn) => fn());
  };
  queue.subscribe(set);
  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    getSnapshot: () => snapshot,
    refresh: () => set(queue.jobs()),
    forChallenge: (challengeId) => snapshot.filter((j) => j.challengeId === challengeId),
  };
}
