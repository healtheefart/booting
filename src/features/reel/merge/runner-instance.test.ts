import type { MergeDeps } from './runner';
import {
  cleanupStaleOnStart,
  getMergeRunner,
  resetMergeJobs,
  resetMergeJobsSafely,
  setMergeUser,
} from './runner-instance';
import { useMergeJobStore } from './store';
import { createJob } from './job-reducer';

// 앱 전체 합치기 실행기 하나에 가짜 네이티브 어댑터를 연결해 로그아웃 정리를 확인한다.
const mockDeleteDir = jest.fn(async (_p: string) => undefined);
const mockGetUserId: { fn: (() => string | null) | null } = { fn: null };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('./native-deps', () => ({
  createNativeFs: () => ({ cacheDir: 'file:///cache/', makeDir: async () => undefined, deleteDir: mockDeleteDir }),
  createNativeMergeDeps: (opts: { getUserId(): string | null }): MergeDeps => {
    mockGetUserId.fn = opts.getUserId;
    return {
      listClips: async () => [{ recordId: 'r1', videoPath: 'g/c/r1.mp4', capturedAt: '2026-11-23T01:00:00Z' }],
      signUrls: async (paths) => Object.fromEntries(paths.map((p) => [p, `https://signed/${p}`])),
      download: async () => undefined,
      merger: { merge: async (_u, o) => ({ uri: `${o.outputDir}${o.outputName}` }), cancel: () => undefined },
      media: { requestSavePermission: async () => true, save: async () => undefined },
      share: async () => undefined,
      fs: { cacheDir: 'file:///cache/', makeDir: async () => undefined, deleteDir: mockDeleteDir },
      newId: () => 'j1',
    };
  },
}));

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
};

beforeEach(() => {
  useMergeJobStore.setState({ job: null });
});

it('AUTH-R9: 실행기를 만든 적 없어도 로그아웃 정리는 합치기 작업을 비움', async () => {
  useMergeJobStore
    .getState()
    .set(createJob('old', { kind: 'day', dayKey: '2026-11-23', intent: 'ask' }, 'file:///cache/'));
  await resetMergeJobs();
  expect(useMergeJobStore.getState().job).toBeNull();
});

it('AUTH-R9: 로그아웃 정리는 앱 전체 실행기의 ready 작업과 임시 폴더를 지움', async () => {
  setMergeUser('u1');
  const runner = getMergeRunner();
  expect(getMergeRunner()).toBe(runner);
  expect(mockGetUserId.fn?.()).toBe('u1');
  await runner.start({ kind: 'day', dayKey: '2026-11-23', intent: 'ask' });
  await flush();
  expect(useMergeJobStore.getState().job?.status).toBe('ready');
  await resetMergeJobs();
  expect(useMergeJobStore.getState().job).toBeNull();
  expect(mockDeleteDir).toHaveBeenCalledWith('file:///cache/merge/j1/');
});

it('REEL-R12: 앱 시작 때 지난 실행의 합치기 임시 폴더 전체를 지움', async () => {
  mockDeleteDir.mockClear();
  await cleanupStaleOnStart();
  expect(mockDeleteDir).toHaveBeenCalledTimes(1);
  expect(mockDeleteDir).toHaveBeenCalledWith('file:///cache/merge/');
});

it('REEL-R12: 폴더를 못 지워도 앱 시작은 막지 않음(다음 시작 때 다시 시도)', async () => {
  mockDeleteDir.mockRejectedValueOnce(new Error('busy'));
  await expect(cleanupStaleOnStart()).resolves.toBeUndefined();
});

it('AUTH-R9: 로그아웃 버튼 없이 사용자가 바뀌어도 합치기 작업과 임시 폴더를 지움', async () => {
  setMergeUser('u1');
  const runner = getMergeRunner();
  await runner.start({ kind: 'day', dayKey: '2026-11-23', intent: 'ask' });
  await flush();
  expect(useMergeJobStore.getState().job?.status).toBe('ready');
  mockDeleteDir.mockClear();
  await resetMergeJobsSafely();
  expect(useMergeJobStore.getState().job).toBeNull();
  expect(mockDeleteDir).toHaveBeenCalledWith('file:///cache/merge/j1/');
});

it('AUTH-R9: 정리가 실패해도 세션 전환 처리를 막지 않음', async () => {
  setMergeUser('u1');
  const runner = getMergeRunner();
  jest.spyOn(runner, 'reset').mockRejectedValueOnce(new Error('boom'));
  await expect(resetMergeJobsSafely()).resolves.toBeUndefined();
});
