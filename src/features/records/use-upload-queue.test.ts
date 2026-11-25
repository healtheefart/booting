import type { UploadJob } from '@/src/lib/upload-queue';
import { useUploadJobActions, useUploadJobs, useUploadQueueRunner } from './use-upload-queue';

// 훅 연결부만 확인한다. React와 대기열 싱글턴은 가짜로 바꾼다.
const mockJobs: UploadJob[] = [
  { id: 'a', challengeId: 'c1' } as UploadJob,
  { id: 'b', challengeId: 'c2' } as UploadJob,
];
const mockStore = { subscribe: jest.fn(), getSnapshot: () => mockJobs };
const mockStart = jest.fn(() => mockStop);
const mockStop = jest.fn();
const mockRetry = jest.fn(async (_id: string) => undefined);
const mockRemove = jest.fn(async (_id: string) => undefined);
jest.mock('./upload-queue-instance', () => ({
  getUploadStore: () => mockStore,
  startUploadQueue: () => mockStart(),
  retryJob: (id: string) => mockRetry(id),
  removeJob: (id: string) => mockRemove(id),
}));
let mockCleanup: (() => void) | void;
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: (fn: () => (() => void) | void) => {
    mockCleanup = fn();
  },
  useMemo: (fn: () => unknown) => fn(),
  useCallback: (fn: unknown) => fn,
  useSyncExternalStore: (_s: unknown, get: () => unknown) => get(),
}));

describe('use-upload-queue', () => {
  it('REC-R14: 러너 훅은 마운트 때 트리거를 시작하고 언마운트 때 해제한다', () => {
    useUploadQueueRunner();
    expect(mockStart).toHaveBeenCalledTimes(1);
    (mockCleanup as () => void)();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('REC-R6: 작업 목록 훅은 전체 또는 챌린지별 작업을 돌려준다', () => {
    expect(useUploadJobs().map((j) => j.id)).toEqual(['a', 'b']);
    expect(useUploadJobs('c2').map((j) => j.id)).toEqual(['b']);
  });

  it('REC-R14: 다시 시도·삭제는 대기열 동작에 이어진다', async () => {
    const actions = useUploadJobActions();
    await actions.retry('a');
    await actions.remove('b');
    expect(mockRetry).toHaveBeenCalledWith('a');
    expect(mockRemove).toHaveBeenCalledWith('b');
  });
});
