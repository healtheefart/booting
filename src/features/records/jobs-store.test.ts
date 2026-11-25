import type { UploadJob } from '@/src/lib/upload-queue';
import { createJobsStore } from './jobs-store';

const job = (id: string): UploadJob => ({
  id,
  userId: 'u1',
  challengeId: 'c',
  groupId: 'g',
  videoUri: 'v',
  thumbUri: null,
  values: {},
  capturedAt: '2026-11-25T00:00:00.000Z',
  durationMs: 3000,
  attempts: 0,
  state: 'pending',
});

function fakeQueue(initial: UploadJob[] = []) {
  let current = initial;
  let listener: (jobs: UploadJob[]) => void = () => undefined;
  return {
    queue: {
      jobs: () => current.map((j) => ({ ...j })),
      subscribe: (fn: (jobs: UploadJob[]) => void) => {
        listener = fn;
        return () => undefined;
      },
    },
    set: (jobs: UploadJob[]) => {
      current = jobs;
      listener(jobs);
    },
    setSilently: (jobs: UploadJob[]) => {
      current = jobs;
    },
  };
}

describe('createJobsStore', () => {
  it('REC-R6: 같은 상태에서는 같은 스냅샷 객체를 돌려준다(React 외부 저장소 규칙)', () => {
    const f = fakeQueue([job('a')]);
    const store = createJobsStore(f.queue);
    store.refresh();
    expect(store.getSnapshot()).toBe(store.getSnapshot());
  });

  it('REC-R6: 처음에는 비어 있고, refresh가 대기열에서 읽어 구독자에게 알린다', () => {
    const f = fakeQueue([job('a')]);
    const store = createJobsStore(f.queue);
    const fn = jest.fn();
    store.subscribe(fn);
    expect(store.getSnapshot()).toEqual([]);
    store.refresh();
    expect(store.getSnapshot().map((j) => j.id)).toEqual(['a']);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('REC-R6: 대기열이 바뀌면(enqueue 등) 스냅샷이 갱신되고 알린다', () => {
    const f = fakeQueue();
    const store = createJobsStore(f.queue);
    const fn = jest.fn();
    store.subscribe(fn);
    f.set([job('a'), job('b')]);
    expect(store.getSnapshot().map((j) => j.id)).toEqual(['a', 'b']);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('REC-R6: 구독을 해제하면 더 알리지 않는다', () => {
    const f = fakeQueue();
    const store = createJobsStore(f.queue);
    const fn = jest.fn();
    const off = store.subscribe(fn);
    off();
    f.set([job('a')]);
    expect(fn).not.toHaveBeenCalled();
  });

  it('REC-R6: 챌린지별로 거르는 도우미', () => {
    const f = fakeQueue();
    const store = createJobsStore(f.queue);
    f.set([
      { ...job('a'), challengeId: 'c1' },
      { ...job('b'), challengeId: 'c2' },
    ]);
    expect(store.forChallenge('c1').map((j) => j.id)).toEqual(['a']);
  });
});
