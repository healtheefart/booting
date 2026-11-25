import { classifyError, nextDelayMs } from './retry';
import type { UploadJob, UploadQueue, UploadQueueDeps } from './types';

// 업로드 대기열(REC-R6, REC-R14, ADR-0009).
// - 작업은 디스크(JobStorage)에 먼저 저장하고, 상태가 바뀔 때마다 다시 저장한다.
// - 타이머를 두지 않는다. 앱 시작·앞으로 옴·네트워크 복구 때 밖에서 process()를 부른다(Task 16).
// - 작업 순서: 썸네일 생성 → 영상 업로드 → 썸네일 업로드 → records INSERT → 기기 파일 삭제.
//   같은 id로 다시 시도하므로 업로드는 덮어쓰고, INSERT는 on conflict do nothing으로 한 건만 남는다.

export const MAX_ONLINE_ATTEMPTS = 10;

export const recordVideoPath = (j: Pick<UploadJob, 'groupId' | 'challengeId' | 'id'>): string =>
  `${j.groupId}/${j.challengeId}/${j.id}.mp4`;
export const recordThumbPath = (j: Pick<UploadJob, 'groupId' | 'challengeId' | 'id'>): string =>
  `${j.groupId}/${j.challengeId}/${j.id}.jpg`;

export function createUploadQueue(deps: UploadQueueDeps): UploadQueue {
  let jobs: UploadJob[] = [];
  let loading: Promise<void> | null = null;
  let running: Promise<void> | null = null;
  let runAgain = false;
  // clear()가 진행 중이면 새 작업을 시작하지 않고, 실패한 작업도 다시 저장하지 않는다(AUTH-R9).
  let clearing = false;
  const listeners = new Set<(jobs: UploadJob[]) => void>();

  const snapshot = (): UploadJob[] => jobs.map((j) => ({ ...j }));

  const ensureLoaded = (): Promise<void> => {
    loading ??= deps.storage.load().then((saved) => {
      // 올리는 중에 앱이 꺼졌던 작업은 처음부터 다시 처리한다.
      jobs = saved.map((j) => (j.state === 'uploading' ? { ...j, state: 'pending' } : { ...j }));
    });
    return loading;
  };

  // save 호출은 하나씩 순서대로 한다. 앞 save가 실패해도 다음 save는 이어서 한다.
  let saving: Promise<void> = Promise.resolve();

  // 디스크에 먼저 쓰고, 끝난 뒤에 listener에 알린다.
  const persist = async (): Promise<void> => {
    const current = snapshot();
    const saved = saving.then(() => deps.storage.save(current));
    saving = saved.catch(() => undefined);
    await saved;
    listeners.forEach((fn) => fn(current.map((j) => ({ ...j }))));
  };

  const find = (id: string): UploadJob | undefined => jobs.find((j) => j.id === id);

  const update = (id: string, patch: Partial<UploadJob>): void => {
    jobs = jobs.map((j) => (j.id === id ? { ...j, ...patch } : j));
  };

  const fail = async (id: string, err: unknown): Promise<void> => {
    const job = find(id);
    if (!job || clearing) return;
    const c = classifyError(err);
    if (c.kind === 'permanent') {
      update(id, { state: 'rejected', rejectCode: c.code });
    } else if (!deps.isOnline()) {
      // 오프라인 때문에 실패했으면 횟수를 세지 않는다.
      update(id, { state: 'pending' });
    } else {
      const attempts = job.attempts + 1;
      if (attempts >= MAX_ONLINE_ATTEMPTS) {
        update(id, { state: 'stalled', attempts, nextAttemptAt: undefined });
      } else {
        const delay = c.retryAfterMs ?? nextDelayMs(attempts, deps.random);
        update(id, { state: 'pending', attempts, nextAttemptAt: deps.now() + delay });
      }
    }
    await persist();
  };

  const runJob = async (id: string): Promise<void> => {
    update(id, { state: 'uploading' });
    await persist();
    let thumbUri: string;
    try {
      const job = find(id);
      if (!job) return;
      if (job.thumbUri === null) {
        thumbUri = await deps.uploader.makeThumbnail(job.videoUri);
        update(id, { thumbUri });
        await persist();
      } else {
        thumbUri = job.thumbUri;
      }
      await deps.uploader.uploadFile(recordVideoPath(job), job.videoUri);
      await deps.uploader.uploadFile(recordThumbPath(job), thumbUri);
      const latest = find(id);
      if (!latest) return;
      await deps.uploader.insertRecord({ ...latest });
    } catch (err) {
      await fail(id, err);
      return;
    }
    const done = find(id);
    jobs = jobs.filter((j) => j.id !== id);
    await persist();
    if (done) {
      // 기록은 이미 서버에 저장됐다. 기기 파일 삭제가 실패해도 기록 처리에는 영향이 없다.
      await deps.deleteLocal(done.videoUri).catch(() => undefined);
      await deps.deleteLocal(thumbUri).catch(() => undefined);
    }
  };

  const runOnce = async (): Promise<void> => {
    await ensureLoaded();
    for (const id of jobs.map((j) => j.id)) {
      if (clearing || !deps.isOnline()) return;
      const job = find(id);
      if (!job || job.state !== 'pending') continue;
      if (deps.shouldProcess && !deps.shouldProcess(job)) continue;
      if (job.nextAttemptAt !== undefined && job.nextAttemptAt > deps.now()) continue;
      await runJob(id);
    }
  };

  let clearPromise: Promise<void> | null = null;

  const doClear = async (): Promise<void> => {
    clearing = true;
    try {
      await ensureLoaded();
      // 올리는 중인 작업이 끝나기를 기다린다. 실패해도 여기서는 무시한다.
      await running?.catch(() => undefined);
      const removed = jobs;
      jobs = [];
      await persist();
      for (const j of removed) {
        await deps.deleteLocal(j.videoUri).catch(() => undefined);
        if (j.thumbUri !== null) await deps.deleteLocal(j.thumbUri).catch(() => undefined);
      }
    } finally {
      clearing = false;
    }
  };

  return {
    async enqueue(job) {
      await ensureLoaded();
      jobs = [...jobs.filter((j) => j.id !== job.id), { ...job, state: 'pending' }];
      await persist();
    },

    process() {
      if (running) {
        runAgain = true;
        return running;
      }
      running = (async () => {
        try {
          do {
            runAgain = false;
            await runOnce();
          } while (runAgain && !clearing);
        } finally {
          running = null;
        }
      })();
      return running;
    },

    async retry(id) {
      await ensureLoaded();
      if (find(id)?.state !== 'stalled') return;
      update(id, { state: 'pending', attempts: 0, nextAttemptAt: undefined });
      await persist();
    },

    async remove(id) {
      await ensureLoaded();
      const job = find(id);
      if (!job) return;
      if (job.state === 'uploading') throw new Error(`upload_in_progress: ${id}`);
      jobs = jobs.filter((j) => j.id !== id);
      await persist();
      await deps.deleteLocal(job.videoUri);
      if (job.thumbUri !== null) await deps.deleteLocal(job.thumbUri);
    },

    clear() {
      // 동시에 불러도 같은 정리를 기다린다. 먼저 끝난 쪽이 보호(clearing)를 풀지 않게 하나로 묶는다.
      clearPromise ??= doClear().finally(() => {
        clearPromise = null;
      });
      return clearPromise;
    },

    jobs: snapshot,

    nextWakeAt() {
      let earliest: number | null = null;
      for (const j of jobs) {
        if (j.state !== 'pending' || j.nextAttemptAt === undefined) continue;
        // 이 앱이 처리하지 않을 작업(다른 사용자 것)의 시각으로는 깨우지 않는다.
        if (deps.shouldProcess && !deps.shouldProcess(j)) continue;
        if (earliest === null || j.nextAttemptAt < earliest) earliest = j.nextAttemptAt;
      }
      return earliest;
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
