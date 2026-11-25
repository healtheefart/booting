import { AppState } from 'react-native';
import type { JobStorage, UploadJob } from '@/src/lib/upload-queue';
import {
  setUploadUser,
  clearUploadQueue,
  enqueueRecord,
  getUploadStore,
  removeJob,
  retryJob,
  startUploadQueue,
} from './upload-queue-instance';

// 실제 대기열(createUploadQueue)에 가짜 저장소·가짜 Supabase·가짜 네트워크를 연결해 한 바퀴를 확인한다.
const mockSaved: { jobs: UploadJob[] } = { jobs: [] };
const mockStorage: JobStorage = {
  load: async () => mockSaved.jobs.map((j) => ({ ...j })),
  save: async (jobs) => {
    mockSaved.jobs = jobs.map((j) => ({ ...j }));
  },
};
jest.mock('./file-job-storage', () => ({ createFileJobStorage: () => mockStorage }));
const mockDeleted: string[] = [];
jest.mock('./native-io', () => ({
  createNativeIO: () => ({
    readBytes: async () => new ArrayBuffer(1),
    makeThumbnail: async (u: string) => u.replace('.mp4', '.jpg'),
  }),
  deleteLocalFile: async (u: string) => {
    mockDeleted.push(u);
  },
}));
const mockUpsert = jest.fn(async (..._a: unknown[]) => ({ error: null as unknown, status: 201 }));
const mockUpload = jest.fn(async (..._a: unknown[]) => ({ error: null as unknown }));
jest.mock('@/src/lib/supabase', () => ({
  getSupabase: () => ({
    storage: { from: () => ({ upload: (...a: unknown[]) => mockUpload(...a) }) },
    from: () => ({ upsert: (...a: unknown[]) => mockUpsert(...a) }),
  }),
}));
const mockNetInfo = {
  fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
  addEventListener: jest.fn(() => () => undefined),
};
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    fetch: () => mockNetInfo.fetch(),
    addEventListener: () => mockNetInfo.addEventListener(),
  },
}));

const job = (id: string, userId = 'u1'): UploadJob => ({
  id,
  userId,
  challengeId: 'c1',
  groupId: 'g1',
  videoUri: `file:///docs/upload-queue/${id}.mp4`,
  thumbUri: null,
  values: {},
  capturedAt: '2026-11-25T01:00:00.000Z',
  durationMs: 3000,
  attempts: 0,
  state: 'pending',
});

const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

beforeAll(() => {
  setUploadUser('u1');
  // jest의 AppState는 currentState가 비어 있다. 앱이 앞에 있는 상태로 둔다.
  (AppState as { currentState: unknown }).currentState = 'active';
});

beforeEach(() => {
  mockUpload.mockClear();
  mockUpsert.mockClear();
  mockDeleted.length = 0;
});

describe('upload queue instance', () => {
  it('AUTH-R9: 다른 사용자가 만든 대기 작업은 올리지 않는다', async () => {
    mockUpsert.mockClear();
    await enqueueRecord(job('other', 'u2'));
    await settle();
    expect(mockUpsert).not.toHaveBeenCalled();
    expect(
      getUploadStore()
        .getSnapshot()
        .map((j) => [j.id, j.userId, j.state]),
    ).toEqual([['other', 'u2', 'pending']]);
  });

  it('AUTH-R9: 그 사용자가 다시 로그인하면 이어서 올라간다', async () => {
    setUploadUser('u2');
    const stop = startUploadQueue();
    await settle();
    stop();
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(getUploadStore().getSnapshot()).toEqual([]);
    setUploadUser('u1');
  });

  it('REC-R6: 기록을 넣으면 바로 처리해 올리고, 올리면 목록에서 빠지며 기기 파일을 지운다', async () => {
    await enqueueRecord(job('a'));
    await settle();
    expect(mockUpload).toHaveBeenCalledTimes(2);
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(getUploadStore().getSnapshot()).toEqual([]);
    expect(mockDeleted).toEqual(expect.arrayContaining(['file:///docs/upload-queue/a.mp4']));
  });

  it('REC-R6: 올리는 도중에는 스토어에 "올리는 중" 작업이 보인다', async () => {
    let release: () => void = () => undefined;
    mockUpsert.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ error: null, status: 201 });
        }),
    );
    await enqueueRecord(job('b'));
    await settle();
    expect(
      getUploadStore()
        .getSnapshot()
        .map((j) => [j.id, j.state]),
    ).toEqual([['b', 'uploading']]);
    release();
    await settle();
    expect(getUploadStore().getSnapshot()).toEqual([]);
  });

  it('REC-R14: 서버가 규칙 위반으로 거부하면 rejected로 남아 이유 코드를 보여 줄 수 있다', async () => {
    mockUpsert.mockResolvedValueOnce({ error: { code: 'P0001', message: 'record_limit_reached' }, status: 400 });
    await enqueueRecord(job('c'));
    await settle();
    expect(getUploadStore().getSnapshot()).toMatchObject([
      { id: 'c', state: 'rejected', rejectCode: 'record_limit_reached' },
    ]);
    await removeJob('c');
    expect(getUploadStore().getSnapshot()).toEqual([]);
  });

  it('REC-R14: 멈춘(stalled) 기록의 다시 시도는 상태를 되돌리고 바로 처리한다', async () => {
    mockSaved.jobs = [{ ...job('d'), state: 'stalled', attempts: 10 }];
    mockUpsert.mockResolvedValue({ error: null, status: 201 });
    await retryJob('d');
    await settle();
    expect(getUploadStore().getSnapshot()).toEqual([]);
  });

  it('AUTH-R9: 로그아웃용 clear는 대기열과 기기 파일을 모두 비운다', async () => {
    mockUpsert.mockResolvedValueOnce({ error: { code: 'P0001', message: 'invalid_values' }, status: 400 });
    await enqueueRecord(job('e'));
    await settle();
    await clearUploadQueue();
    expect(getUploadStore().getSnapshot()).toEqual([]);
    expect(mockSaved.jobs).toEqual([]);
    expect(mockDeleted).toEqual(expect.arrayContaining(['file:///docs/upload-queue/e.mp4']));
  });

  it('REC-R14: startUploadQueue는 시작 때 처리하고 해제 함수를 돌려준다', async () => {
    mockSaved.jobs = [job('f')];
    const stop = startUploadQueue();
    await settle();
    expect(getUploadStore().getSnapshot()).toEqual([]);
    expect(mockNetInfo.addEventListener).toHaveBeenCalled();
    expect(() => stop()).not.toThrow();
  });
});
