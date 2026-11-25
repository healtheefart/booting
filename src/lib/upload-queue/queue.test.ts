import { createUploadQueue } from './queue';
import type { JobStorage, UploadJob } from './types';

type Call = string;

function setup(opts: { saved?: UploadJob[]; online?: boolean; shouldProcess?: (j: UploadJob) => boolean } = {}) {
  const calls: Call[] = [];
  let disk: UploadJob[] = opts.saved ?? [];
  let online = opts.online ?? true;
  let now = 1_000_000;
  const storage: JobStorage = {
    load: jest.fn(async () => disk.map((j) => ({ ...j }))),
    save: jest.fn(async (jobs: UploadJob[]) => {
      calls.push(`save:${jobs.map((j) => `${j.id}/${j.state}`).join(',')}`);
      disk = jobs.map((j) => ({ ...j }));
    }),
  };
  const failures: { step: string; err: unknown }[] = [];
  const failAt = (step: string) => {
    const i = failures.findIndex((f) => f.step === step);
    if (i >= 0) {
      const [f] = failures.splice(i, 1);
      throw f?.err;
    }
  };
  const uploader = {
    makeThumbnail: jest.fn(async (uri: string) => {
      calls.push(`thumb:${uri}`);
      failAt('thumb');
      return `${uri}.jpg`;
    }),
    uploadFile: jest.fn(async (path: string, uri: string) => {
      calls.push(`upload:${path}<-${uri}`);
      failAt('upload');
    }),
    insertRecord: jest.fn(async (job: UploadJob) => {
      calls.push(`insert:${job.id}`);
      failAt('insert');
    }),
  };
  const deleteLocal = jest.fn(async (uri: string) => {
    calls.push(`delete:${uri}`);
  });
  const queue = createUploadQueue({
    storage,
    uploader,
    isOnline: () => online,
    now: () => now,
    random: () => 0.5,
    deleteLocal,
    shouldProcess: opts.shouldProcess,
  });
  return {
    queue,
    calls,
    storage,
    uploader,
    deleteLocal,
    disk: () => disk,
    fail: (step: string, err: unknown, times = 1) => {
      for (let i = 0; i < times; i++) failures.push({ step, err });
    },
    setOnline: (v: boolean) => {
      online = v;
    },
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const job = (id = 'r1', extra: Partial<UploadJob> = {}): UploadJob => ({
  id,
  userId: 'u1',
  challengeId: 'c1',
  groupId: 'g1',
  videoUri: `file:///v/${id}.mp4`,
  thumbUri: null,
  values: { amount: 4500 },
  capturedAt: '2026-11-23T00:00:00.000Z',
  durationMs: 3000,
  attempts: 0,
  state: 'pending',
  ...extra,
});

const network = () => new TypeError('Network request failed');

describe('createUploadQueue', () => {
  it('AUTH-R9: 다른 사용자가 만든 대기 작업은 올리지 않고 그대로 둔다', async () => {
    const t = setup({ saved: [job('mine'), job('theirs', { userId: 'u2' })], shouldProcess: (j) => j.userId === 'u1' });
    await t.queue.process();
    expect(t.uploader.insertRecord).toHaveBeenCalledTimes(1);
    expect(t.queue.jobs().map((j) => [j.id, j.state])).toEqual([['theirs', 'pending']]);
    expect(t.queue.nextWakeAt()).toBeNull();
  });

  it('AUTH-R9: 그 사용자가 다시 로그인하면(조건이 맞으면) 이어서 올라간다', async () => {
    let me = 'u1';
    const t = setup({ saved: [job('theirs', { userId: 'u2' })], shouldProcess: (j) => j.userId === me });
    await t.queue.process();
    expect(t.uploader.insertRecord).not.toHaveBeenCalled();
    me = 'u2';
    await t.queue.process();
    expect(t.uploader.insertRecord).toHaveBeenCalledTimes(1);
    expect(t.queue.jobs()).toEqual([]);
  });

  it('REC-R6: enqueue 즉시 storage.save 호출(디스크 먼저)', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    expect(t.storage.save).toHaveBeenCalledTimes(1);
    expect(t.disk().map((j) => j.id)).toEqual(['r1']);
    expect(t.uploader.uploadFile).not.toHaveBeenCalled();
    expect(t.queue.jobs()[0]?.state).toBe('pending');
  });

  it('REC-R6: enqueue는 이미 저장된 작업을 지우지 않는다', async () => {
    const t = setup({ saved: [job('old')] });
    await t.queue.enqueue(job('new'));
    expect(t.disk().map((j) => j.id)).toEqual(['old', 'new']);
  });

  it('REC-R6: 순서 썸네일→영상→썸네일 업로드→insert→deleteLocal', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    t.calls.length = 0;
    await t.queue.process();
    const work = t.calls.filter((c) => !c.startsWith('save:'));
    expect(work).toEqual([
      'thumb:file:///v/r1.mp4',
      'upload:g1/c1/r1.mp4<-file:///v/r1.mp4',
      'upload:g1/c1/r1.jpg<-file:///v/r1.mp4.jpg',
      'insert:r1',
      'delete:file:///v/r1.mp4',
      'delete:file:///v/r1.mp4.jpg',
    ]);
    expect(t.queue.jobs()).toEqual([]);
    expect(t.disk()).toEqual([]);
  });

  it('REC-R6: 새 queue가 storage.load로 이어서 처리', async () => {
    const t = setup({ saved: [job('r1')] });
    await t.queue.process();
    expect(t.storage.load).toHaveBeenCalledTimes(1);
    expect(t.uploader.insertRecord).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }));
    expect(t.disk()).toEqual([]);
  });

  it('REC-R6: 앱이 올리는 중에 꺼졌던 작업(uploading)은 다시 처리한다', async () => {
    const t = setup({ saved: [job('r1', { state: 'uploading' })] });
    await t.queue.process();
    expect(t.uploader.insertRecord).toHaveBeenCalledTimes(1);
  });

  it('REC-R6: 만든 썸네일 경로를 저장해 두고 재시도 때 다시 만들지 않는다', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    t.fail('upload', network());
    await t.queue.process();
    expect(t.disk()[0]?.thumbUri).toBe('file:///v/r1.mp4.jpg');
    t.advance(60 * 60_000);
    await t.queue.process();
    expect(t.uploader.makeThumbnail).toHaveBeenCalledTimes(1);
    expect(t.queue.jobs()).toEqual([]);
  });

  it('REC-R6: 업로드 후 insert 전에 실패해도 같은 id로 다시 보낸다', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    t.fail('insert', network());
    await t.queue.process();
    t.advance(60 * 60_000);
    await t.queue.process();
    expect(t.uploader.insertRecord.mock.calls.map(([j]) => j.id)).toEqual(['r1', 'r1']);
    expect(t.queue.jobs()).toEqual([]);
  });

  it('REC-R14: 일시 실패는 attempts를 올리고 지터 지연 뒤로 미룬다', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    t.fail('upload', network());
    await t.queue.process();
    const [j] = t.queue.jobs();
    expect(j?.state).toBe('pending');
    expect(j?.attempts).toBe(1);
    expect(j?.nextAttemptAt).toBe(1_000_000 + 1000); // floor(0.5 × 2000)
    expect(t.disk()[0]?.attempts).toBe(1);
  });

  it('REC-R6: nextAttemptAt 전에는 시도하지 않음', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    t.fail('upload', network());
    await t.queue.process();
    t.uploader.makeThumbnail.mockClear();
    t.uploader.uploadFile.mockClear();
    t.advance(999);
    await t.queue.process();
    expect(t.uploader.uploadFile).not.toHaveBeenCalled();
    t.advance(1);
    await t.queue.process();
    expect(t.uploader.uploadFile).toHaveBeenCalled();
  });

  it('REC-R14: Retry-After가 있으면 그 값만큼 미룬다', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    t.fail('insert', Object.assign(new Error('busy'), { status: 429, headers: { 'Retry-After': '120' } }));
    await t.queue.process();
    expect(t.queue.jobs()[0]?.nextAttemptAt).toBe(1_000_000 + 120_000);
  });

  it('REC-R14: 오프라인이면 process가 아무것도 안 하고 attempts 그대로', async () => {
    const t = setup({ online: false });
    await t.queue.enqueue(job());
    await t.queue.process();
    expect(t.uploader.makeThumbnail).not.toHaveBeenCalled();
    expect(t.uploader.uploadFile).not.toHaveBeenCalled();
    expect(t.queue.jobs()[0]?.attempts).toBe(0);
  });

  it('REC-R14: 시도 중에 오프라인이 되어 실패하면 횟수를 세지 않는다', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    t.uploader.uploadFile.mockImplementationOnce(async () => {
      t.setOnline(false);
      throw network();
    });
    await t.queue.process();
    const [j] = t.queue.jobs();
    expect(j?.attempts).toBe(0);
    expect(j?.state).toBe('pending');
    expect(j?.nextAttemptAt).toBeUndefined();
  });

  it('REC-R14: 온라인 10회 실패 시 stalled, retry()가 attempts 0', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    t.fail('upload', network(), 10);
    for (let i = 0; i < 10; i++) {
      await t.queue.process();
      t.advance(15 * 60_000);
    }
    expect(t.queue.jobs()[0]).toMatchObject({ state: 'stalled', attempts: 10 });
    expect(t.disk()[0]?.state).toBe('stalled');

    t.uploader.uploadFile.mockClear();
    await t.queue.process();
    expect(t.uploader.uploadFile).not.toHaveBeenCalled();

    await t.queue.retry('r1');
    expect(t.queue.jobs()[0]).toMatchObject({ state: 'pending', attempts: 0 });
    expect(t.disk()[0]).toMatchObject({ state: 'pending', attempts: 0 });
    await t.queue.process();
    expect(t.queue.jobs()).toEqual([]);
  });

  it('REC-R14: permanent면 rejected와 rejectCode', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    t.fail('insert', { code: 'P0001', message: 'record_limit_reached' });
    await t.queue.process();
    expect(t.queue.jobs()[0]).toMatchObject({ state: 'rejected', rejectCode: 'record_limit_reached', attempts: 0 });
    expect(t.disk()[0]?.state).toBe('rejected');

    t.uploader.insertRecord.mockClear();
    t.advance(60 * 60_000);
    await t.queue.process();
    expect(t.uploader.insertRecord).not.toHaveBeenCalled();
  });

  it('REC-R14: 삭제(remove)는 작업과 기기 파일을 지운다', async () => {
    const t = setup();
    await t.queue.enqueue(job('r1', { thumbUri: 'file:///v/r1.jpg' }));
    await t.queue.remove('r1');
    expect(t.queue.jobs()).toEqual([]);
    expect(t.disk()).toEqual([]);
    expect(t.deleteLocal).toHaveBeenCalledWith('file:///v/r1.mp4');
    expect(t.deleteLocal).toHaveBeenCalledWith('file:///v/r1.jpg');
  });

  it('REC-R14: 한 작업이 실패해도 다음 작업은 처리한다', async () => {
    const t = setup();
    await t.queue.enqueue(job('r1'));
    await t.queue.enqueue(job('r2'));
    t.fail('insert', { code: 'P0001', message: 'invalid_values' });
    await t.queue.process();
    expect(t.queue.jobs().map((j) => [j.id, j.state])).toEqual([['r1', 'rejected']]);
  });

  it('REC-R6: process가 겹쳐 불려도 같은 작업을 두 번 올리지 않는다', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    await Promise.all([t.queue.process(), t.queue.process()]);
    expect(t.uploader.insertRecord).toHaveBeenCalledTimes(1);
  });

  it('CTAB-R8: subscribe는 바뀐 목록을 알리고, 해제하면 더 알리지 않는다', async () => {
    const t = setup();
    const seen: string[][] = [];
    const off = t.queue.subscribe((jobs) => seen.push(jobs.map((j) => `${j.id}/${j.state}`)));
    await t.queue.enqueue(job());
    expect(seen.at(-1)).toEqual(['r1/pending']);
    await t.queue.process();
    expect(seen).toContainEqual(['r1/uploading']);
    expect(seen.at(-1)).toEqual([]);
    off();
    const n = seen.length;
    await t.queue.enqueue(job('r2'));
    expect(seen.length).toBe(n);
  });

  it('AUTH-R9: 다른 사용자 작업의 nextAttemptAt은 nextWakeAt에 세지 않는다', async () => {
    const t = setup({
      saved: [job('theirs', { userId: 'u2', nextAttemptAt: 5 }), job('mine', { nextAttemptAt: 9_000_000 })],
      shouldProcess: (j) => j.userId === 'u1',
    });
    await t.queue.process();
    expect(t.queue.nextWakeAt()).toBe(9_000_000);
  });

  it('REC-R14: nextWakeAt은 대기 중인 작업의 가장 이른 nextAttemptAt(없으면 null)', async () => {
    const t = setup({
      saved: [
        job('r1', { nextAttemptAt: 1_005_000 }),
        job('r2', { nextAttemptAt: 1_002_000 }),
        job('r3', { state: 'stalled', nextAttemptAt: 1_001_000 }),
        job('r4', { state: 'rejected', nextAttemptAt: 1_001_000 }),
      ],
      online: false,
    });
    expect(t.queue.nextWakeAt()).toBeNull(); // 아직 불러오지 않음
    await t.queue.process();
    expect(t.queue.nextWakeAt()).toBe(1_002_000);
  });

  it('REC-R14: 미룰 작업이 없으면 nextWakeAt은 null, 일시 실패 뒤에는 그 시각', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    expect(t.queue.nextWakeAt()).toBeNull();
    t.fail('upload', network());
    await t.queue.process();
    expect(t.queue.nextWakeAt()).toBe(1_000_000 + 1000);
  });

  it('REC-R6: listener는 storage.save가 끝난 뒤에 알림을 받는다(디스크 먼저)', async () => {
    const t = setup();
    let release: () => void = () => undefined;
    (t.storage.save as jest.Mock).mockImplementationOnce(() => new Promise<void>((r) => (release = r)));
    const seen: string[][] = [];
    t.queue.subscribe((jobs) => seen.push(jobs.map((j) => j.id)));
    const p = t.queue.enqueue(job());
    await new Promise((r) => setImmediate(r));
    expect(t.storage.save).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([]);
    release();
    await p;
    expect(seen).toEqual([['r1']]);
  });

  it('REC-R6: storage.save 호출은 겹치지 않고 순서대로 이어진다', async () => {
    const t = setup();
    let release: () => void = () => undefined;
    (t.storage.save as jest.Mock).mockImplementationOnce(() => new Promise<void>((r) => (release = r)));
    const a = t.queue.enqueue(job('r1'));
    const b = t.queue.enqueue(job('r2'));
    await new Promise((r) => setImmediate(r));
    expect(t.storage.save).toHaveBeenCalledTimes(1);
    release();
    await Promise.all([a, b]);
    expect(t.storage.save).toHaveBeenCalledTimes(2);
    expect(t.disk().map((j) => j.id)).toEqual(['r1', 'r2']);
  });

  it('REC-R14: 올리는 중(uploading)인 작업은 remove가 거부한다', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    let release: () => void = () => undefined;
    t.uploader.uploadFile.mockImplementationOnce(() => new Promise<void>((r) => (release = r)));
    const running = t.queue.process();
    await new Promise((r) => setImmediate(r));
    expect(t.queue.jobs()[0]?.state).toBe('uploading');
    await expect(t.queue.remove('r1')).rejects.toThrow();
    expect(t.queue.jobs().map((j) => j.id)).toEqual(['r1']);
    expect(t.deleteLocal).not.toHaveBeenCalled();
    release();
    await running;
  });

  it('REC-R6: jobs()는 복사본이라 밖에서 바꿔도 대기열이 바뀌지 않는다', async () => {
    const t = setup();
    await t.queue.enqueue(job());
    const [j] = t.queue.jobs();
    if (j) j.attempts = 99;
    expect(t.queue.jobs()[0]?.attempts).toBe(0);
  });
  it('AUTH-R9: clear()는 올리는 중인 작업이 끝나기를 기다린 뒤 모든 작업과 기기 파일을 지운다', async () => {
    const t = setup();
    await t.queue.enqueue(job('r1'));
    await t.queue.enqueue(job('r2'));
    let release: () => void = () => undefined;
    t.uploader.uploadFile.mockImplementationOnce(() => new Promise<void>((r) => (release = r)));
    const running = t.queue.process();
    await new Promise((r) => setImmediate(r));
    expect(t.queue.jobs()[0]?.state).toBe('uploading');

    let cleared = false;
    const clearing = t.queue.clear().then(() => {
      cleared = true;
    });
    await new Promise((r) => setImmediate(r));
    expect(cleared).toBe(false);

    release();
    await running;
    await clearing;
    expect(cleared).toBe(true);
    expect(t.queue.jobs()).toEqual([]);
    expect(t.disk()).toEqual([]);
    const deleted = t.deleteLocal.mock.calls.map((c) => c[0]);
    expect(deleted).toEqual(expect.arrayContaining(['file:///v/r1.mp4', 'file:///v/r2.mp4']));
    // 올리던 작업은 끝까지 갔고, 기다리는 동안 두 번째 작업은 시작하지 않았다.
    expect(t.uploader.insertRecord).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'r2' }));
  });

  it('AUTH-R9: clear() 뒤에는 실패로 되돌아온 작업도 다시 시도하지 않는다', async () => {
    const t = setup();
    await t.queue.enqueue(job('r1'));
    let rejectUpload: (e: unknown) => void = () => undefined;
    t.uploader.uploadFile.mockImplementationOnce(() => new Promise<void>((_, rej) => (rejectUpload = rej)));
    const running = t.queue.process();
    await new Promise((r) => setImmediate(r));

    const clearing = t.queue.clear();
    rejectUpload(network());
    await running;
    await clearing;

    expect(t.queue.jobs()).toEqual([]);
    expect(t.disk()).toEqual([]);
    // 썸네일은 실패 전에 만들어졌으므로 그 파일도 지운다.
    expect(t.deleteLocal).toHaveBeenCalledWith('file:///v/r1.mp4.jpg');
    t.uploader.uploadFile.mockClear();
    await t.queue.process();
    expect(t.uploader.uploadFile).not.toHaveBeenCalled();
    expect(t.disk()).toEqual([]);
  });
  it('AUTH-R9: clear()를 동시에 두 번 불러도 같은 정리를 기다린다', async () => {
    const t = setup();
    await t.queue.enqueue(job('r1'));
    await t.queue.enqueue(job('r2'));
    let release: () => void = () => undefined;
    t.uploader.uploadFile.mockImplementationOnce(() => new Promise<void>((r) => (release = r)));
    const running = t.queue.process();
    await new Promise((r) => setImmediate(r));

    const first = t.queue.clear();
    const second = t.queue.clear();
    expect(second).toBe(first);
    release();
    await running;
    await Promise.all([first, second]);
    expect(t.queue.jobs()).toEqual([]);
    expect(t.disk()).toEqual([]);
    // 끝난 뒤에는 새 clear()가 다시 동작한다.
    await t.queue.enqueue(job('r3'));
    await t.queue.clear();
    expect(t.disk()).toEqual([]);
  });
});
