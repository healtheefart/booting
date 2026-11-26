import type { MergeDeps } from './runner';
import { getMergeRunner, resetMergeJobs, setMergeUser } from './runner-instance';
import { useMergeJobStore } from './store';
import { createJob } from './job-reducer';

// 앱 전체 합치기 실행기 하나에 가짜 네이티브 어댑터를 연결해 로그아웃 정리를 확인한다.
const mockDeleteDir = jest.fn(async (_p: string) => undefined);
const mockGetUserId: { fn: (() => string | null) | null } = { fn: null };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('./native-deps', () => ({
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
  expect(mockGetUserId.fn?.()).toBeNull();
});
