import { classifyMergeError, DOWNLOAD_FAILED_CODE, isHttp403 } from './classify-error';
import { createJob, isActive } from './job-reducer';
import { useMergeJobStore } from './store';
import type { MergeEvent, MergeJob, MergeRequest } from './types';

export type MergeClip = { recordId: string; videoPath: string | null; capturedAt: string };

export type MergeDeps = {
  listClips(req: MergeRequest): Promise<MergeClip[]>;
  signUrls(paths: string[]): Promise<Record<string, string>>;
  download(url: string, destUri: string, signal: AbortSignal): Promise<void>;
  merger: {
    merge(
      uris: string[],
      opts: { width: 720; height: 1280; outputDir: string; outputName: string },
      onProgress: (ratio: number) => void,
    ): Promise<{ uri: string }>;
    cancel(): void;
  };
  media: { requestSavePermission(): Promise<boolean>; save(uri: string): Promise<void> };
  share(uri: string): Promise<void>;
  fs: { cacheDir: string; makeDir(p: string): Promise<void>; deleteDir(p: string): Promise<void> };
  newId(): string;
};

export type StartResult = { ok: true } | { ok: false; reason: 'busy'; job: MergeJob };

export type MergeRunner = {
  start(req: MergeRequest): Promise<StartResult>;
  cancel(): Promise<void>;
  choose(action: 'save' | 'share'): Promise<'ok' | 'permission_denied'>;
  dismiss(): Promise<void>;
  retry(): Promise<StartResult>;
  /** 로그아웃 정리(AUTH-R9): 진행 중이면 멈추고, 저장 중이면 끝나기를 기다린 뒤, 임시 폴더를 지우고 작업과 다시 시도할 요청을 비운다. */
  reset(): Promise<void>;
};

// 동시에 내려받는 클립 수 상한
const MAX_PARALLEL_DOWNLOADS = 4;

// 정리할 때 진행 중인 내려받기·합치기가 끝나기를 기다리는 상한(ms). 네이티브가 끝내 응답하지 않아도 지우기는 한다.
export const CLEANUP_WAIT_MS = 10_000;

type Ctx = {
  id: string;
  tempDir: string;
  controller: AbortController;
  ended: boolean; // 끝(done·failed·canceled·dismiss)이 정해졌다. 늦게 끝난 작업은 이 뒤로 상태를 바꾸지 않는다.
  cleaning: Promise<void> | null; // tempDir 정리(작업마다 한 번). 나중에 부른 쪽도 같은 정리가 끝나기를 기다린다
  choosing: boolean; // ready에서 저장·공유를 고르는 중(두 번 누름 방지)
  // 진행 중인 makeDir·내려받기·합치기. 정리는 이것들이 끝난 뒤 지운다(늦게 쓴 파일·폴더가 남지 않게)
  inflight: Promise<unknown>[];
  // 저장·공유 중인 작업. 로그아웃 정리는 이것이 끝난 뒤 비운다(저장 파일 손상 방지)
  delivering: Promise<unknown> | null;
};

// 서명 URL이 오류 메시지·job에 들어가지 않도록 새 오류로 감싼다.
const downloadError = (): Error => Object.assign(new Error('download_failed'), { code: DOWNLOAD_FAILED_CODE });

// 클립 목록·서명 URL을 받지 못한 것도 네트워크 문제로 보고 download_failed로 분류한다(REEL-R8).
const asDownload = <T>(p: Promise<T>): Promise<T> =>
  p.catch(() => {
    throw downloadError();
  });

// 임시 폴더에 쓰는 작업을 기록해 두고 그대로 돌려준다.
const track = <T>(ctx: Ctx, p: Promise<T>): Promise<T> => {
  ctx.inflight.push(p);
  return p;
};

// 모두 끝나거나(성공·실패 무관) 상한 시간이 지나면 끝난다.
const settleOrTimeout = (ps: Promise<unknown>[]): Promise<void> =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, CLEANUP_WAIT_MS);
    void Promise.allSettled(ps).then(() => {
      clearTimeout(timer);
      resolve();
    });
  });

/**
 * 하루 영상·날짜 전체 합치기를 실행한다. 화면과 무관하게 store에 상태를 쓰므로 구독자가 없어도 끝까지 진행한다.
 * 내려받기 파일은 `${tempDir}clip_<순번>.mp4`이고 순번은 captured_at 오름차순으로 1부터 센다.
 */
export function createMergeRunner(deps: MergeDeps, store: typeof useMergeJobStore = useMergeJobStore): MergeRunner {
  let current: Ctx | null = null;
  let lastRequest: MergeRequest | null = null;

  const currentJob = () => store.getState().job;
  const alive = (ctx: Ctx) => !ctx.ended && currentJob()?.id === ctx.id;
  const dispatch = (ctx: Ctx, ev: MergeEvent) => {
    if (alive(ctx)) store.getState().dispatch(ev);
  };

  const cleanup = (ctx: Ctx): Promise<void> => {
    ctx.cleaning ??= removeTempDir(ctx);
    return ctx.cleaning;
  };

  const removeTempDir = async (ctx: Ctx) => {
    // 실패한 작업이 있어도 지우기는 시도한다. 실패 처리는 파이프라인이 한다.
    await settleOrTimeout(ctx.inflight);
    try {
      await deps.fs.deleteDir(ctx.tempDir);
    } catch {
      // 지우지 못한 임시 파일은 다음 앱 시작 때 정리한다(REEL-R12)
    }
  };

  // 끝 상태(finished·failed·canceled)를 한 번만 정한다. 상태는 바로 바꾸고, 돌려준 promise는 임시 폴더 정리까지 기다린다.
  const finish = (ctx: Ctx, ev: MergeEvent): Promise<void> | null => {
    if (!alive(ctx)) return null;
    dispatch(ctx, ev);
    ctx.ended = true;
    return cleanup(ctx);
  };
  const end = async (ctx: Ctx, ev: MergeEvent) => {
    await finish(ctx, ev);
  };

  const downloadOne = async (ctx: Ctx, path: string, url: string | undefined, dest: string) => {
    if (!url) throw downloadError();
    const { signal } = ctx.controller;
    try {
      await track(ctx, deps.download(url, dest, signal));
      return;
    } catch (err) {
      if (!isHttp403(err) || !alive(ctx)) throw downloadError();
    }
    // 서명 URL이 만료됐으면 그 경로만 다시 서명해 한 번 더 받는다(REEL-R13)
    const again = (await asDownload(deps.signUrls([path])))[path];
    if (!again || !alive(ctx)) throw downloadError();
    try {
      await track(ctx, deps.download(again, dest, signal));
    } catch {
      throw downloadError();
    }
  };

  const downloadAll = async (ctx: Ctx, paths: string[], urls: Record<string, string>, dests: string[]) => {
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < paths.length && alive(ctx)) {
        const i = next++;
        const path = paths[i] as string;
        await downloadOne(ctx, path, urls[path], dests[i] as string);
        done++;
        dispatch(ctx, { type: 'download-progress', done, total: paths.length });
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL_DOWNLOADS, paths.length) }, worker));
    } catch (err) {
      ctx.controller.abort(); // 하나라도 실패하면 나머지 내려받기를 멈춘다
      throw err;
    }
  };

  const deliver = async (ctx: Ctx, action: 'save' | 'share', uri: string) => {
    dispatch(ctx, { type: 'saving' });
    const delivering = action === 'save' ? deps.media.save(uri) : deps.share(uri);
    ctx.delivering = delivering;
    await delivering;
    await end(ctx, { type: 'finished' });
  };

  const pipeline = async (ctx: Ctx, req: MergeRequest, fileName: string) => {
    try {
      // 저장이면 내려받기 전에 권한부터 확인한다(REEL-R6)
      if (req.intent === 'save') {
        const granted = await deps.media.requestSavePermission();
        if (!alive(ctx)) return;
        if (!granted) return await end(ctx, { type: 'failed', error: 'permission_denied' });
      }

      const clips = await asDownload(deps.listClips(req));
      if (!alive(ctx)) return;
      const sorted = [...clips].sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt));
      const paths = sorted.flatMap((c) => (c.videoPath === null ? [] : [c.videoPath]));
      const job = currentJob() as MergeJob;
      store.getState().set({ ...job, skipped: sorted.length - paths.length });
      if (paths.length === 0) return await end(ctx, { type: 'failed', error: 'no_clips' });

      await track(ctx, deps.fs.makeDir(ctx.tempDir));
      if (!alive(ctx)) return;
      const urls = await asDownload(deps.signUrls(paths));
      if (!alive(ctx)) return;
      const dests = paths.map((_, i) => `${ctx.tempDir}clip_${i + 1}.mp4`);
      await downloadAll(ctx, paths, urls, dests);
      if (!alive(ctx)) return;

      dispatch(ctx, { type: 'merge-progress', ratio: 0 }); // 합치기 시작: merging으로 바뀐다
      const out = await track(
        ctx,
        deps.merger.merge(dests, { width: 720, height: 1280, outputDir: ctx.tempDir, outputName: fileName }, (ratio) =>
          dispatch(ctx, { type: 'merge-progress', ratio }),
        ),
      );
      if (!alive(ctx)) return;
      dispatch(ctx, { type: 'merged', uri: out.uri });

      if (req.intent === 'ask') return; // ready에서 사용자가 고를 때까지 기다린다(MY-R5)
      await deliver(ctx, req.intent, out.uri);
    } catch (err) {
      await end(ctx, { type: 'failed', error: classifyMergeError(err) });
    }
  };

  const start = async (req: MergeRequest): Promise<StartResult> => {
    const existing = currentJob();
    if (existing && isActive(existing)) return { ok: false, reason: 'busy', job: existing };
    const job = createJob(deps.newId(), req, deps.fs.cacheDir);
    const ctx: Ctx = {
      id: job.id,
      tempDir: job.tempDir,
      controller: new AbortController(),
      ended: false,
      cleaning: null,
      choosing: false,
      inflight: [],
      delivering: null,
    };
    current = ctx;
    lastRequest = req;
    store.getState().set(job);
    void pipeline(ctx, req, job.fileName);
    return { ok: true };
  };

  const cancel = async () => {
    const ctx = current;
    if (!ctx || !alive(ctx) || currentJob()?.status === 'saving') return;
    ctx.controller.abort();
    try {
      deps.merger.cancel();
    } catch {
      // 네이티브 취소가 실패해도 상태 전환과 임시 폴더 정리는 끝까지 한다. 늦게 온 결과는 alive 검사로 버린다.
    }
    // 화면은 정리를 기다리지 않는다. 임시 폴더는 진행 중인 내려받기·합치기가 끝난 뒤 뒤에서 지운다.
    void finish(ctx, { type: 'canceled' });
  };

  const choose = async (action: 'save' | 'share'): Promise<'ok' | 'permission_denied'> => {
    const ctx = current;
    const job = currentJob();
    if (!ctx || !alive(ctx) || ctx.choosing || job?.status !== 'ready' || !job.outputUri) return 'ok';
    ctx.choosing = true;
    try {
      if (action === 'save') {
        const granted = await deps.media.requestSavePermission();
        if (!granted) return 'permission_denied';
        if (!alive(ctx)) return 'ok';
      }
      await deliver(ctx, action, job.outputUri);
    } catch (err) {
      await end(ctx, { type: 'failed', error: classifyMergeError(err) });
    } finally {
      ctx.choosing = false;
    }
    return 'ok';
  };

  const dismiss = async () => {
    const ctx = current;
    const job = currentJob();
    if (ctx && alive(ctx) && job?.status === 'ready') {
      // 저장·공유하지 않고 ready를 떠난다
      ctx.ended = true;
      store.getState().set(null);
      await cleanup(ctx);
    } else if (job && !isActive(job)) {
      store.getState().set(null); // 끝난 작업은 임시 폴더를 이미 지웠다
    }
  };

  const retry = async (): Promise<StartResult> => {
    const req = currentJob()?.request ?? lastRequest;
    if (!req) throw new Error('nothing_to_retry');
    return start(req);
  };

  const reset = async () => {
    const ctx = current;
    current = null;
    lastRequest = null;
    if (!ctx) {
      store.getState().set(null);
      return;
    }
    const status = alive(ctx) ? currentJob()?.status : undefined;
    if (status === 'saving' && ctx.delivering) await settleOrTimeout([ctx.delivering]);
    if (!ctx.ended) {
      ctx.ended = true; // 이 뒤로 늦게 온 결과·진행률은 버린다
      ctx.controller.abort();
      if (status === 'downloading' || status === 'merging') {
        try {
          deps.merger.cancel();
        } catch {
          // 네이티브 취소가 실패해도 정리는 끝까지 한다
        }
      }
    }
    store.getState().set(null);
    await cleanup(ctx);
  };

  return { start, cancel, choose, dismiss, retry, reset };
}
