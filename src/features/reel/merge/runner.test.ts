import { CLEANUP_WAIT_MS, createMergeRunner, type MergeClip, type MergeDeps } from './runner';
import { useMergeJobStore } from './store';
import type { MergeRequest } from './types';

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
};

const CACHE = 'file:///cache/';
const TEMP = 'file:///cache/merge/j1/';
const OUT = `${TEMP}booting_2026-11-23.mp4`;

const dayReq = (intent: MergeRequest['intent']): MergeRequest => ({ kind: 'day', dayKey: '2026-11-23', intent });

const clip = (n: number, capturedAt: string, videoPath: string | null = `u/c/${n}.mp4`): MergeClip => ({
  recordId: `r${n}`,
  videoPath,
  capturedAt,
});

const threeClips = [
  clip(2, '2026-11-23T10:00:00+09:00'),
  clip(3, '2026-11-23T11:00:00+09:00'),
  clip(1, '2026-11-23T09:00:00+09:00'),
];

function makeDeps(clips: MergeClip[] = threeClips) {
  let ids = 0;
  const deps = {
    listClips: jest.fn(async (_req: MergeRequest) => clips),
    signUrls: jest.fn(async (paths: string[]) =>
      Object.fromEntries(paths.map((p) => [p, `https://signed/${p}?token=secret`])),
    ),
    download: jest.fn(async (_url: string, _dest: string, _signal: AbortSignal): Promise<void> => undefined),
    merger: {
      merge: jest.fn(
        async (
          _uris: string[],
          opts: { width: 720; height: 1280; outputDir: string; outputName: string },
          onProgress: (ratio: number) => void,
        ) => {
          onProgress(0.5);
          return { uri: `${opts.outputDir}${opts.outputName}` };
        },
      ),
      cancel: jest.fn(),
    },
    media: {
      requestSavePermission: jest.fn(async (): Promise<boolean> => true),
      save: jest.fn(async (_uri: string): Promise<void> => undefined),
    },
    share: jest.fn(async (_uri: string): Promise<void> => undefined),
    fs: {
      cacheDir: CACHE,
      makeDir: jest.fn(async (_p: string): Promise<void> => undefined),
      deleteDir: jest.fn(async (_p: string): Promise<void> => undefined),
    },
    newId: jest.fn(() => `j${++ids}`),
  } satisfies MergeDeps;
  return deps;
}

const job = () => useMergeJobStore.getState().job;

beforeEach(() => {
  useMergeJobStore.setState({ job: null });
});

it('REEL-R5: captured_at 오름차순으로 merge에 넘김', async () => {
  const deps = makeDeps();
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(deps.signUrls).toHaveBeenCalledWith(['u/c/1.mp4', 'u/c/2.mp4', 'u/c/3.mp4']);
  expect(deps.download.mock.calls.map((c) => [c[0], c[1]])).toEqual([
    ['https://signed/u/c/1.mp4?token=secret', `${TEMP}clip_1.mp4`],
    ['https://signed/u/c/2.mp4?token=secret', `${TEMP}clip_2.mp4`],
    ['https://signed/u/c/3.mp4?token=secret', `${TEMP}clip_3.mp4`],
  ]);
  expect(deps.fs.makeDir).toHaveBeenCalledWith(TEMP);
  expect(deps.merger.merge).toHaveBeenCalledWith(
    [`${TEMP}clip_1.mp4`, `${TEMP}clip_2.mp4`, `${TEMP}clip_3.mp4`],
    { width: 720, height: 1280, outputDir: TEMP, outputName: 'booting_2026-11-23.mp4' },
    expect.any(Function),
  );
});

it('MY-R5: video_path null 클립은 빼고 skipped에 개수', async () => {
  const deps = makeDeps([
    clip(1, '2026-11-23T09:00:00+09:00'),
    clip(2, '2026-11-23T10:00:00+09:00', null),
    clip(3, '2026-11-23T11:00:00+09:00', null),
  ]);
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('ask'));
  await flush();
  expect(job()).toMatchObject({ status: 'ready', skipped: 2 });
  expect(deps.merger.merge.mock.calls[0]?.[0]).toEqual([`${TEMP}clip_1.mp4`]);
});

it('MY-R5: 모두 만료면 no_clips로 failed, 다운로드 없음', async () => {
  const deps = makeDeps([clip(1, '2026-11-23T09:00:00+09:00', null)]);
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(job()).toMatchObject({ status: 'failed', error: 'no_clips', skipped: 1 });
  expect(deps.signUrls).not.toHaveBeenCalled();
  expect(deps.download).not.toHaveBeenCalled();
  expect(deps.merger.merge).not.toHaveBeenCalled();
});

it('REEL-R5: 클립 1개도 merge 호출', async () => {
  const deps = makeDeps([clip(1, '2026-11-23T09:00:00+09:00')]);
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(deps.merger.merge).toHaveBeenCalledTimes(1);
  expect(deps.merger.merge.mock.calls[0]?.[0]).toEqual([`${TEMP}clip_1.mp4`]);
  expect(job()?.status).toBe('done');
});

it('MY-R5: 내려받기 동시 4개를 넘지 않음', async () => {
  const clips = Array.from({ length: 10 }, (_, i) =>
    clip(i + 1, `2026-11-23T${String(i + 10).padStart(2, '0')}:00:00+09:00`),
  );
  const deps = makeDeps(clips);
  const pending: Deferred<void>[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  deps.download.mockImplementation(async () => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    const d = deferred<void>();
    pending.push(d);
    await d.promise;
    inFlight--;
  });
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(pending).toHaveLength(4);
  for (let i = 0; i < 10; i++) {
    pending[i]?.resolve();
    await flush();
    if (i === 0) expect(job()?.progress).toBeCloseTo(0.04);
  }
  expect(deps.download).toHaveBeenCalledTimes(10);
  expect(maxInFlight).toBe(4);
  expect(job()?.status).toBe('done');
});

it('REEL-R13: 서명 URL 403이면 그 경로만 다시 서명해 한 번 더, 또 403이면 download_failed', async () => {
  // 한 번 403 뒤 다시 서명하면 성공
  const deps = makeDeps();
  let first = true;
  deps.download.mockImplementation(async (url: string) => {
    if (url.includes('u/c/2.mp4') && first) {
      first = false;
      throw Object.assign(new Error('Forbidden'), { status: 403 });
    }
  });
  deps.signUrls.mockImplementation(async (paths: string[]) =>
    Object.fromEntries(paths.map((p) => [p, paths.length === 1 ? `https://resigned/${p}` : `https://signed/${p}`])),
  );
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(deps.signUrls).toHaveBeenCalledTimes(2);
  expect(deps.signUrls).toHaveBeenLastCalledWith(['u/c/2.mp4']);
  expect(deps.download).toHaveBeenCalledWith('https://resigned/u/c/2.mp4', `${TEMP}clip_2.mp4`, expect.anything());
  expect(job()?.status).toBe('done');

  // 다시 서명해도 403이면 download_failed, 서명 URL은 job에 남지 않음
  useMergeJobStore.setState({ job: null });
  const deps2 = makeDeps();
  deps2.download.mockImplementation(async (url: string) => {
    if (url.includes('u/c/2.mp4')) throw Object.assign(new Error(`403 ${url}`), { status: 403 });
  });
  const runner2 = createMergeRunner(deps2);
  await runner2.start(dayReq('share'));
  await flush();
  expect(deps2.signUrls).toHaveBeenCalledTimes(2);
  expect(deps2.signUrls).toHaveBeenLastCalledWith(['u/c/2.mp4']);
  expect(job()).toMatchObject({ status: 'failed', error: 'download_failed' });
  expect(JSON.stringify(job())).not.toContain('token');
  expect(JSON.stringify(job())).not.toContain('https://');
  expect(deps2.merger.merge).not.toHaveBeenCalled();
});

it('REEL-R13: 403이 아닌 내려받기 오류는 다시 서명하지 않고 download_failed', async () => {
  const deps = makeDeps();
  deps.download.mockRejectedValue(new Error('network'));
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(deps.signUrls).toHaveBeenCalledTimes(1);
  expect(job()).toMatchObject({ status: 'failed', error: 'download_failed' });
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
});

it('REEL-R13: 서명 URL이 빠진 경로는 download_failed', async () => {
  const deps = makeDeps();
  deps.signUrls.mockResolvedValue({});
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(deps.download).not.toHaveBeenCalled();
  expect(job()).toMatchObject({ status: 'failed', error: 'download_failed' });
});

it('REEL-R6: intent save면 내려받기 전에 권한 확인, 거부면 permission_denied로 failed하고 다운로드 없음', async () => {
  const deps = makeDeps();
  deps.media.requestSavePermission.mockResolvedValue(false);
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('save'));
  await flush();
  expect(job()).toMatchObject({ status: 'failed', error: 'permission_denied' });
  expect(deps.listClips).not.toHaveBeenCalled();
  expect(deps.download).not.toHaveBeenCalled();
  expect(deps.media.save).not.toHaveBeenCalled();
  expect(deps.fs.deleteDir).toHaveBeenCalledWith(TEMP);
});

it('REEL-R6: intent save 성공이면 save(outputUri) 뒤 done', async () => {
  const deps = makeDeps();
  const saving = deferred<void>();
  deps.media.save.mockReturnValue(saving.promise);
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('save'));
  await flush();
  expect(deps.media.requestSavePermission.mock.invocationCallOrder[0] ?? Infinity).toBeLessThan(
    deps.listClips.mock.invocationCallOrder[0] ?? 0,
  );
  expect(deps.media.save).toHaveBeenCalledWith(OUT);
  expect(job()).toMatchObject({ status: 'saving', outputUri: OUT });
  saving.resolve();
  await flush();
  expect(job()).toMatchObject({ status: 'done', progress: 1 });
  expect(deps.share).not.toHaveBeenCalled();
});

it('REEL-R7: intent share면 share(outputUri) 뒤 done', async () => {
  const deps = makeDeps();
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(deps.share).toHaveBeenCalledWith(OUT);
  expect(deps.media.requestSavePermission).not.toHaveBeenCalled();
  expect(job()?.status).toBe('done');
});

it('REEL-R8: 저장이 실패하면 failed', async () => {
  const deps = makeDeps();
  deps.media.save.mockRejectedValue(new Error('io'));
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('save'));
  await flush();
  expect(job()).toMatchObject({ status: 'failed', error: 'unknown' });
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
});

it("MY-R5: intent ask면 ready에서 멈추고 choose('share') 뒤 done", async () => {
  const deps = makeDeps();
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('ask'));
  await flush();
  expect(job()).toMatchObject({ status: 'ready', outputUri: OUT });
  expect(deps.share).not.toHaveBeenCalled();
  expect(deps.media.save).not.toHaveBeenCalled();
  await expect(runner.choose('share')).resolves.toBe('ok');
  expect(deps.share).toHaveBeenCalledWith(OUT);
  expect(job()?.status).toBe('done');
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
});

it("REEL-R6: ready에서 choose('save') 권한 거부면 'permission_denied' 반환하고 ready 유지", async () => {
  const deps = makeDeps();
  deps.media.requestSavePermission.mockResolvedValue(false);
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('ask'));
  await flush();
  await expect(runner.choose('save')).resolves.toBe('permission_denied');
  expect(job()?.status).toBe('ready');
  expect(deps.media.save).not.toHaveBeenCalled();
  expect(deps.fs.deleteDir).not.toHaveBeenCalled();

  // 권한을 켠 뒤 다시 고르면 저장된다
  deps.media.requestSavePermission.mockResolvedValue(true);
  await expect(runner.choose('save')).resolves.toBe('ok');
  expect(deps.media.save).toHaveBeenCalledWith(OUT);
  expect(job()?.status).toBe('done');
});

it('REEL-R12: ready가 아니면 choose는 아무것도 하지 않음', async () => {
  const deps = makeDeps();
  const runner = createMergeRunner(deps);
  await expect(runner.choose('share')).resolves.toBe('ok');
  await runner.start(dayReq('share'));
  await flush();
  await expect(runner.choose('share')).resolves.toBe('ok');
  expect(deps.share).toHaveBeenCalledTimes(1);
});

it('REEL-R13: done·failed·canceled·dismiss 모두 tempDir 삭제', async () => {
  // done
  let deps = makeDeps();
  let runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(job()?.status).toBe('done');
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
  expect(deps.fs.deleteDir).toHaveBeenCalledWith(TEMP);

  // failed
  useMergeJobStore.setState({ job: null });
  deps = makeDeps();
  deps.merger.merge.mockRejectedValue({ code: 'E_MERGE_FAILED' });
  runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(job()).toMatchObject({ status: 'failed', error: 'merge_failed' });
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
  expect(deps.fs.deleteDir).toHaveBeenCalledWith(TEMP);

  // canceled (네이티브 cancel이 진행 중인 합치기를 E_CANCELED로 끝낸다)
  useMergeJobStore.setState({ job: null });
  deps = makeDeps();
  const pendingMerge = deferred<{ uri: string }>();
  deps.merger.merge.mockReturnValue(pendingMerge.promise);
  deps.merger.cancel.mockImplementation(() => pendingMerge.reject({ code: 'E_CANCELED' }));
  runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  await runner.cancel();
  await runner.cancel();
  await flush();
  expect(job()?.status).toBe('canceled');
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
  expect(deps.fs.deleteDir).toHaveBeenCalledWith(TEMP);

  // dismiss
  useMergeJobStore.setState({ job: null });
  deps = makeDeps();
  runner = createMergeRunner(deps);
  await runner.start(dayReq('ask'));
  await flush();
  expect(job()?.status).toBe('ready');
  await runner.dismiss();
  await runner.dismiss();
  expect(job()).toBeNull();
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
  expect(deps.fs.deleteDir).toHaveBeenCalledWith(TEMP);
});

it('REEL-R12: 끝난 작업을 dismiss하면 job만 비우고 다시 지우지 않음', async () => {
  const deps = makeDeps();
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  await runner.dismiss();
  expect(job()).toBeNull();
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
});

it('REEL-R12: 진행 중 start는 busy와 현재 job', async () => {
  const deps = makeDeps();
  deps.listClips.mockReturnValue(new Promise(() => {}));
  const runner = createMergeRunner(deps);
  await expect(runner.start(dayReq('share'))).resolves.toEqual({ ok: true });
  const current = job();
  const second = await runner.start(dayReq('save'));
  expect(second).toEqual({ ok: false, reason: 'busy', job: current });
  expect(deps.newId).toHaveBeenCalledTimes(1);
  expect(job()).toBe(current);
});

it('REEL-R12: 구독자가 없어도 작업이 끝까지 진행', async () => {
  const deps = makeDeps();
  const runner = createMergeRunner(deps);
  // 구독자(useMergeJobStore.subscribe, 컴포넌트) 없이 시작
  await runner.start(dayReq('share'));
  await flush();
  expect(job()).toMatchObject({ status: 'done', progress: 1 });
  expect(deps.share).toHaveBeenCalledTimes(1);
});

it('MY-R6: cancel은 다운로드 abort와 merger.cancel 호출 뒤 canceled', async () => {
  const deps = makeDeps();
  const signals: AbortSignal[] = [];
  // 실제 내려받기처럼 abort되면 거부로 끝난다
  deps.download.mockImplementation((_u: string, _d: string, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<void>((_res, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
  });
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(signals).toHaveLength(3);
  expect(signals.every((s) => !s.aborted)).toBe(true);
  await runner.cancel();
  expect(signals.every((s) => s.aborted)).toBe(true);
  expect(deps.merger.cancel).toHaveBeenCalledTimes(1);
  expect(job()?.status).toBe('canceled');
  await flush();
  expect(deps.fs.deleteDir).toHaveBeenCalledWith(TEMP);
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
});

it('MY-R6: 취소 후 늦게 끝난 내려받기는 상태를 바꾸지 않음', async () => {
  const deps = makeDeps();
  const pending: Deferred<void>[] = [];
  deps.download.mockImplementation(() => {
    const d = deferred<void>();
    pending.push(d);
    return d.promise;
  });
  const order: string[] = [];
  deps.fs.deleteDir.mockImplementation(async () => {
    order.push('deleteDir');
  });
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  pending[0]?.resolve();
  await flush();
  await runner.cancel();
  const canceled = job();
  expect(canceled?.status).toBe('canceled'); // 상태는 내려받기를 기다리지 않고 바로 바뀐다
  await flush();
  expect(deps.fs.deleteDir).not.toHaveBeenCalled(); // 남은 내려받기가 끝나기 전에는 지우지 않는다
  order.push('download-1');
  pending[1]?.resolve();
  await flush();
  expect(deps.fs.deleteDir).not.toHaveBeenCalled();
  order.push('download-2');
  pending[2]?.reject(new Error('aborted'));
  await flush();
  expect(job()).toBe(canceled);
  expect(canceled?.status).toBe('canceled');
  expect(deps.merger.merge).not.toHaveBeenCalled();
  expect(deps.fs.makeDir).toHaveBeenCalledTimes(1);
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
  expect(order).toEqual(['download-1', 'download-2', 'deleteDir']);
});

it('REEL-R13: 실패 시 남은 내려받기가 끝난 뒤 deleteDir 1회', async () => {
  const deps = makeDeps();
  const pending: Deferred<void>[] = [];
  deps.download.mockImplementation((url: string) => {
    if (url.includes('u/c/2.mp4')) return Promise.reject(new Error('network'));
    const d = deferred<void>();
    pending.push(d);
    return d.promise;
  });
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(job()).toMatchObject({ status: 'failed', error: 'download_failed' });
  expect(pending).toHaveLength(2);
  expect(deps.fs.deleteDir).not.toHaveBeenCalled();
  pending[0]?.resolve();
  await flush();
  expect(deps.fs.deleteDir).not.toHaveBeenCalled();
  pending[1]?.reject(new Error('aborted'));
  await flush();
  expect(job()).toMatchObject({ status: 'failed', error: 'download_failed' });
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
  expect(deps.fs.deleteDir).toHaveBeenCalledWith(TEMP);
});

it('MY-R6: listClips 중 취소하면 폴더를 만들지 않음', async () => {
  const deps = makeDeps();
  const list = deferred<MergeClip[]>();
  deps.listClips.mockReturnValue(list.promise);
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await runner.cancel();
  list.resolve(threeClips);
  await flush();
  expect(deps.fs.makeDir).not.toHaveBeenCalled();
  expect(deps.signUrls).not.toHaveBeenCalled();
  expect(job()?.status).toBe('canceled');
});

it('MY-R6: 취소 후 늦게 끝난 합치기와 진행률은 상태를 바꾸지 않음', async () => {
  const deps = makeDeps();
  const merging = deferred<{ uri: string }>();
  let progress: (r: number) => void = () => {};
  deps.merger.merge.mockImplementation(async (_u, _o, onProgress) => {
    progress = onProgress;
    return merging.promise;
  });
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  progress(0.2);
  expect(job()?.status).toBe('merging');
  await runner.cancel();
  const canceled = job();
  progress(0.9);
  merging.resolve({ uri: OUT });
  await flush();
  expect(job()).toBe(canceled);
  expect(deps.share).not.toHaveBeenCalled();
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
});

it('MY-R6: 취소 후 늦게 실패한 합치기도 상태를 바꾸지 않음', async () => {
  const deps = makeDeps();
  const merging = deferred<{ uri: string }>();
  deps.merger.merge.mockReturnValue(merging.promise);
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  await runner.cancel();
  merging.reject({ code: 'E_MERGE_FAILED' });
  await flush();
  expect(job()?.status).toBe('canceled');
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
});

it('MY-R6: 작업이 없거나 끝났으면 cancel은 아무것도 하지 않음', async () => {
  const deps = makeDeps();
  const runner = createMergeRunner(deps);
  await runner.cancel();
  expect(deps.merger.cancel).not.toHaveBeenCalled();
  await runner.start(dayReq('share'));
  await flush();
  await runner.cancel();
  expect(job()?.status).toBe('done');
  expect(deps.merger.cancel).not.toHaveBeenCalled();
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
});

it('REEL-R8: merge 거부(E_NO_SPACE)면 no_space로 failed, retry는 같은 request로 새 job', async () => {
  const deps = makeDeps();
  deps.merger.merge.mockRejectedValueOnce({ code: 'E_NO_SPACE' });
  const runner = createMergeRunner(deps);
  const req = dayReq('share');
  await runner.start(req);
  await flush();
  expect(job()).toMatchObject({ id: 'j1', status: 'failed', error: 'no_space' });
  await expect(runner.retry()).resolves.toEqual({ ok: true });
  expect(job()).toMatchObject({ id: 'j2', request: req, status: 'downloading', error: null });
  await flush();
  expect(job()).toMatchObject({ id: 'j2', status: 'done' });
  expect(deps.fs.deleteDir).toHaveBeenCalledWith('file:///cache/merge/j2/');
});

it('REEL-R8: 진행 중 retry는 busy, 작업이 없으면 오류', async () => {
  const deps = makeDeps();
  deps.listClips.mockReturnValue(new Promise(() => {}));
  const runner = createMergeRunner(deps);
  await expect(runner.retry()).rejects.toThrow('nothing_to_retry');
  await runner.start(dayReq('share'));
  await expect(runner.retry()).resolves.toMatchObject({ ok: false, reason: 'busy' });
});

it('REEL-R12: 다른 작업으로 바뀐 store에는 이전 작업 이벤트를 넣지 않음', async () => {
  const deps = makeDeps();
  const list = deferred<MergeClip[]>();
  deps.listClips.mockReturnValue(list.promise);
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  useMergeJobStore.setState({ job: null });
  list.resolve(threeClips);
  await flush();
  expect(job()).toBeNull();
  expect(deps.fs.makeDir).not.toHaveBeenCalled();
});

it('REEL-R12: 주입한 store를 쓴다', async () => {
  const deps = makeDeps();
  const set = jest.fn();
  const fakeStore = Object.assign(() => undefined, {
    getState: () => ({ job: null, set, dispatch: jest.fn() }),
  }) as unknown as typeof useMergeJobStore;
  deps.listClips.mockReturnValue(new Promise(() => {}));
  const runner = createMergeRunner(deps, fakeStore);
  await runner.start(dayReq('share'));
  expect(set).toHaveBeenCalledWith(expect.objectContaining({ id: 'j1' }));
  expect(job()).toBeNull();
});

it("REEL-R6: choose('save') 권한 확인 중 취소하면 저장하지 않음", async () => {
  const deps = makeDeps();
  const perm = deferred<boolean>();
  deps.media.requestSavePermission.mockReturnValue(perm.promise);
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('ask'));
  await flush();
  const chosen = runner.choose('save');
  await runner.cancel();
  perm.resolve(true);
  await expect(chosen).resolves.toBe('ok');
  expect(deps.media.save).not.toHaveBeenCalled();
  expect(job()?.status).toBe('canceled');
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
});

it('REEL-R13: 임시 폴더 삭제가 실패해도 작업은 끝남', async () => {
  const deps = makeDeps();
  deps.fs.deleteDir.mockRejectedValue(new Error('io'));
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(job()?.status).toBe('done');
});

it('REEL-R8: ready에서 고른 공유가 실패하면 failed', async () => {
  const deps = makeDeps();
  deps.share.mockRejectedValue(new Error('share'));
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('ask'));
  await flush();
  await expect(runner.choose('share')).resolves.toBe('ok');
  expect(job()).toMatchObject({ status: 'failed', error: 'unknown' });
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
});

it('REEL-R13: makeDir 중 cancel하면 makeDir이 끝난 뒤 deleteDir 1회', async () => {
  const deps = makeDeps();
  const making = deferred<void>();
  const order: string[] = [];
  deps.fs.makeDir.mockImplementation(async () => {
    await making.promise;
    order.push('makeDir');
  });
  deps.fs.deleteDir.mockImplementation(async () => {
    order.push('deleteDir');
  });
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(deps.fs.makeDir).toHaveBeenCalledTimes(1);
  const canceling = runner.cancel();
  await flush();
  expect(job()?.status).toBe('canceled');
  expect(deps.fs.deleteDir).not.toHaveBeenCalled();
  making.resolve();
  await canceling;
  await flush();
  expect(order).toEqual(['makeDir', 'deleteDir']);
  expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
  expect(deps.signUrls).not.toHaveBeenCalled();
});

it('MY-R6: merger.cancel이 throw해도 취소는 끝까지 진행', async () => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  try {
    const deps = makeDeps();
    deps.merger.merge.mockReturnValue(new Promise(() => {}));
    deps.merger.cancel.mockImplementation(() => {
      throw new Error('native');
    });
    const runner = createMergeRunner(deps);
    await runner.start(dayReq('share'));
    await flush();
    await expect(runner.cancel()).resolves.toBeUndefined();
    expect(job()?.status).toBe('canceled');
    // 끝나지 않는 합치기는 기다림 상한 뒤에 지운다
    await flush();
    expect(deps.fs.deleteDir).not.toHaveBeenCalled();
    jest.advanceTimersByTime(CLEANUP_WAIT_MS);
    await flush();
    expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
    expect(job()?.status).toBe('canceled');
  } finally {
    jest.useRealTimers();
  }
});

it('REEL-R12: 합치기 시작 때 merging 상태를 거침', async () => {
  const deps = makeDeps();
  deps.merger.merge.mockReturnValue(new Promise(() => {}));
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(job()).toMatchObject({ status: 'merging' });
  expect(job()?.progress).toBeCloseTo(0.4);
});

it('REEL-R8: listClips·signUrls 실패는 download_failed', async () => {
  const deps = makeDeps();
  deps.listClips.mockRejectedValue(new Error('offline'));
  const runner = createMergeRunner(deps);
  await runner.start(dayReq('share'));
  await flush();
  expect(job()).toMatchObject({ status: 'failed', error: 'download_failed' });

  useMergeJobStore.setState({ job: null });
  const deps2 = makeDeps();
  deps2.signUrls.mockRejectedValue(new Error('offline'));
  const runner2 = createMergeRunner(deps2);
  await runner2.start(dayReq('share'));
  await flush();
  expect(job()).toMatchObject({ status: 'failed', error: 'download_failed' });
});

describe('reset(로그아웃 정리)', () => {
  it('AUTH-R9: 로그아웃 정리는 진행 중·ready 합치기를 끝내고 임시 폴더를 지움', async () => {
    // ready(저장·공유 고르기 대기)
    const deps = makeDeps();
    const runner = createMergeRunner(deps);
    await runner.start(dayReq('ask'));
    await flush();
    expect(job()?.status).toBe('ready');
    await runner.reset();
    expect(job()).toBeNull();
    expect(deps.fs.deleteDir).toHaveBeenCalledWith(TEMP);
    expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
    await expect(runner.retry()).rejects.toThrow('nothing_to_retry');

    // downloading(내려받는 중)
    const deps2 = makeDeps();
    const signals: AbortSignal[] = [];
    deps2.download.mockImplementation((_u: string, _d: string, signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<void>((_res, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
    });
    const runner2 = createMergeRunner(deps2);
    await runner2.start(dayReq('share'));
    await flush();
    expect(job()?.status).toBe('downloading');
    await runner2.reset();
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(deps2.merger.cancel).toHaveBeenCalledTimes(1);
    expect(job()).toBeNull();
    expect(deps2.fs.deleteDir).toHaveBeenCalledWith(TEMP);
    expect(deps2.fs.deleteDir).toHaveBeenCalledTimes(1);
    await flush();
    expect(job()).toBeNull(); // 늦게 끝난 내려받기가 작업을 되살리지 않는다
    await expect(runner2.retry()).rejects.toThrow('nothing_to_retry');
  });

  it('AUTH-R9: 저장 중이면 저장이 끝난 뒤 비움', async () => {
    const deps = makeDeps();
    const saving = deferred<void>();
    deps.media.save.mockReturnValue(saving.promise);
    const runner = createMergeRunner(deps);
    await runner.start(dayReq('save'));
    await flush();
    expect(job()?.status).toBe('saving');
    let resetDone = false;
    const resetting = runner.reset().then(() => {
      resetDone = true;
    });
    await flush();
    expect(resetDone).toBe(false);
    expect(deps.merger.cancel).not.toHaveBeenCalled();
    saving.resolve();
    await resetting;
    expect(job()).toBeNull();
    expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R9: 이미 시작된 임시 폴더 삭제가 끝난 뒤 reset이 끝남', async () => {
    const deps = makeDeps();
    deps.listClips.mockReturnValue(new Promise(() => {}));
    const deleting = deferred<void>();
    deps.fs.deleteDir.mockReturnValue(deleting.promise);
    const runner = createMergeRunner(deps);
    await runner.start(dayReq('share'));
    await runner.cancel(); // 정리가 뒤에서 시작된다
    await flush();
    expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
    let resetDone = false;
    const resetting = runner.reset().then(() => {
      resetDone = true;
    });
    await flush();
    expect(resetDone).toBe(false);
    deleting.resolve();
    await resetting;
    expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1);
    expect(job()).toBeNull();
  });

  it('AUTH-R9: 끝난 작업이나 작업이 없어도 reset은 job과 다시 시도 요청을 비움', async () => {
    const deps = makeDeps();
    deps.merger.merge.mockRejectedValue(Object.assign(new Error('x'), { code: 'E_MERGE_FAILED' }));
    const runner = createMergeRunner(deps);
    await runner.reset(); // 작업 없음
    expect(job()).toBeNull();
    await runner.start(dayReq('share'));
    await flush();
    expect(job()?.status).toBe('failed');
    await runner.reset();
    expect(job()).toBeNull();
    expect(deps.fs.deleteDir).toHaveBeenCalledTimes(1); // 실패 때 이미 지웠다
    await expect(runner.retry()).rejects.toThrow('nothing_to_retry');
  });
});
