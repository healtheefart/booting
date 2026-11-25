import type { UploadJob } from '@/src/lib/upload-queue';
import { useOnRecordsUploaded, useUploadJobActions, useUploadJobs, useUploadQueueRunner } from './use-upload-queue';

// 훅 연결부만 확인한다. React와 대기열 싱글턴은 가짜로 바꾼다.
const mockJobs: UploadJob[] = [
  { id: 'a', userId: 'u1', challengeId: 'c1' } as UploadJob,
  { id: 'b', userId: 'u1', challengeId: 'c2' } as UploadJob,
  { id: 'x', userId: 'u2', challengeId: 'c1' } as UploadJob,
];
let mockSnapshot: UploadJob[] = mockJobs;
const mockStore = { subscribe: jest.fn(), getSnapshot: () => mockSnapshot };
const mockStart = jest.fn(() => mockStop);
const mockStop = jest.fn();
const mockRetry = jest.fn(async (_id: string) => undefined);
const mockRemove = jest.fn(async (_id: string) => undefined);
const mockSetUser = jest.fn();
jest.mock('./upload-queue-instance', () => ({
  setUploadUser: (id: string | null) => mockSetUser(id),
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
    useUploadQueueRunner('u1');
    expect(mockSetUser).toHaveBeenCalledWith('u1');
    expect(mockStart).toHaveBeenCalledTimes(1);
    (mockCleanup as () => void)();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R9: 러너가 내려가면(로그아웃·세션 끝) 대기열 사용자도 지운다', () => {
    mockSetUser.mockClear();
    useUploadQueueRunner('u1');
    (mockCleanup as () => void)();
    expect(mockSetUser).toHaveBeenLastCalledWith(null);
  });

  it('AUTH-R9: 사용자를 모르면 처리를 시작하지 않는다', () => {
    mockStart.mockClear();
    mockSetUser.mockClear();
    useUploadQueueRunner(null);
    expect(mockSetUser).toHaveBeenCalledWith(null);
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('REC-R6: 작업 목록 훅은 전체 또는 챌린지별 작업을 돌려준다', () => {
    expect(useUploadJobs('u1').map((j) => j.id)).toEqual(['a', 'b']);
    expect(useUploadJobs('u1', 'c2').map((j) => j.id)).toEqual(['b']);
  });

  it('AUTH-R9: 목록은 현재 사용자가 만든 작업만 보여 준다(다른 사용자 것은 숨김)', () => {
    expect(useUploadJobs('u1', 'c1').map((j) => j.id)).toEqual(['a']);
    expect(useUploadJobs('u2').map((j) => j.id)).toEqual(['x']);
    expect(useUploadJobs(null)).toEqual([]);
  });

  it('REC-R14: 다시 시도·삭제는 대기열 동작에 이어진다', async () => {
    const actions = useUploadJobActions();
    await actions.retry('a');
    await actions.remove('b');
    expect(mockRetry).toHaveBeenCalledWith('a');
    expect(mockRemove).toHaveBeenCalledWith('b');
  });

  it('REC-R6: 올라간 기록이 대기열에서 빠지면 그 챌린지 id로 알려 준다', () => {
    let notify: () => void = () => undefined;
    mockStore.subscribe.mockImplementation((fn: () => void) => {
      notify = fn;
      return () => undefined;
    });
    mockSnapshot = [
      { id: 'a', userId: 'u1', challengeId: 'c1', state: 'uploading' } as UploadJob,
      { id: 'r', userId: 'u1', challengeId: 'c2', state: 'rejected' } as UploadJob,
    ];
    const onUploaded = jest.fn();
    useOnRecordsUploaded(onUploaded);
    notify(); // 변화 없음
    expect(onUploaded).not.toHaveBeenCalled();
    mockSnapshot = [];
    notify();
    expect(onUploaded).toHaveBeenCalledWith(['c1']); // 거부된 c2는 알리지 않는다
    notify(); // 이미 알린 변화는 다시 알리지 않는다
    expect(onUploaded).toHaveBeenCalledTimes(1);
  });
});
