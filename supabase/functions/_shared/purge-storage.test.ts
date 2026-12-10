import {
  fetchPendingRows,
  handlePurge,
  listRecursive,
  purgeRow,
  runPurge,
  type DeletionRow,
  type PendingTable,
  type StorageLike,
} from './purge-storage.ts';

/** 가짜 Storage: bucket별 파일 경로 집합. list는 폴더(id null)와 파일을 100개씩 돌려준다. */
function fakeStorage(files: Record<string, string[]>, opts: { removeError?: string } = {}) {
  const store: Record<string, Set<string>> = {};
  for (const [b, ps] of Object.entries(files)) store[b] = new Set(ps);
  const calls = { list: [] as string[], offsets: [] as number[], remove: [] as { bucket: string; paths: string[] }[] };
  const storage: StorageLike = {
    async list(bucket, prefix, { limit, offset }) {
      calls.list.push(`${bucket}:${prefix}`);
      calls.offsets.push(offset);
      const base = prefix === '' ? '' : prefix.replace(/\/$/, '') + '/';
      const entries = new Map<string, string | null>();
      for (const p of [...(store[bucket] ?? [])].sort()) {
        if (!p.startsWith(base)) continue;
        const rest = p.slice(base.length);
        const slash = rest.indexOf('/');
        if (slash === -1) entries.set(rest, 'file-id');
        else if (!entries.has(rest.slice(0, slash))) entries.set(rest.slice(0, slash), null);
      }
      return [...entries].slice(offset, offset + limit).map(([name, id]) => ({ name, id }));
    },
    async remove(bucket, paths) {
      calls.remove.push({ bucket, paths });
      if (opts.removeError) throw new Error(opts.removeError);
      for (const p of paths) store[bucket]?.delete(p);
    },
  };
  return { storage, store, calls };
}

const row = (over: Partial<DeletionRow>): DeletionRow => ({
  id: 1,
  bucket: 'records',
  path: 'g1/',
  is_prefix: true,
  ...over,
});

describe('purge-storage', () => {
  it('GRP-R14: 접두사 행은 그 행의 bucket에서만 지움', async () => {
    const { storage, store } = fakeStorage({
      records: ['g1/c1/a.mp4', 'g1/c1/a.jpg', 'g2/c1/b.mp4'],
      avatars: ['g1/x.jpg'],
    });
    expect(await purgeRow(storage, row({ bucket: 'records', path: 'g1/' }))).toEqual({ ok: true });
    expect([...store.records!]).toEqual(['g2/c1/b.mp4']);
    expect([...store.avatars!]).toEqual(['g1/x.jpg']);
  });

  it('GRP-R14: 접두사 아래 중첩 폴더와 250개 파일을 모두 지움', async () => {
    const paths = Array.from({ length: 250 }, (_, i) => `g1/c${i % 3}/sub/f${i}.mp4`);
    paths.push('g1/top.mp4', 'g10/other.mp4');
    const { storage, store, calls } = fakeStorage({ records: paths });
    expect(await listRecursive(storage, 'records', 'g1/')).toHaveLength(251);
    expect(await purgeRow(storage, row({}))).toEqual({ ok: true });
    expect([...store.records!]).toEqual(['g10/other.mp4']);
    // 한 번에 너무 많이 지우지 않고 나눠서 remove한다
    expect(calls.remove.every((c) => c.paths.length <= 100)).toBe(true);
  });

  it('GRP-R14: 한 폴더 250개는 100개씩 세 번 list해서 모두 지움', async () => {
    const paths = Array.from({ length: 250 }, (_, i) => `g1/f${i}.mp4`);
    const { storage, store, calls } = fakeStorage({ records: paths });
    expect(await purgeRow(storage, row({}))).toEqual({ ok: true });
    expect(calls.offsets).toEqual([0, 100, 200]);
    expect(store.records!.size).toBe(0);
  });

  it('GRP-R14: 정확히 100개면 빈 두 번째 페이지를 확인하고 멈춤', async () => {
    const paths = Array.from({ length: 100 }, (_, i) => `g1/f${i}.mp4`);
    const { storage, store, calls } = fakeStorage({ records: paths });
    expect(await purgeRow(storage, row({}))).toEqual({ ok: true });
    expect(calls.offsets).toEqual([0, 100]);
    expect(store.records!.size).toBe(0);
  });

  it('GRP-R14: 빈 접두사 행은 지우지 않고 실패 처리', async () => {
    const { storage, store, calls } = fakeStorage({ records: ['g1/a.mp4'] });
    for (const path of ['', '/', '//']) {
      const r = await purgeRow(storage, row({ path }));
      expect(r.ok).toBe(false);
    }
    expect(calls.list).toHaveLength(0);
    expect(calls.remove).toHaveLength(0);
    expect(store.records!.size).toBe(1);
  });

  it('GRP-R14: 접두사 아래 파일이 없으면 remove 없이 성공', async () => {
    const { storage, calls } = fakeStorage({ records: [] });
    expect(await purgeRow(storage, row({}))).toEqual({ ok: true });
    expect(calls.remove).toHaveLength(0);
  });

  it('REC-R12: 파일 경로 행은 list 없이 remove 1번', async () => {
    const { storage, store, calls } = fakeStorage({ records: ['g1/c1/a.mp4', 'g1/c1/b.mp4'] });
    const r = await purgeRow(storage, row({ path: 'g1/c1/a.mp4', is_prefix: false }));
    expect(r).toEqual({ ok: true });
    expect(calls.list).toHaveLength(0);
    expect(calls.remove).toEqual([{ bucket: 'records', paths: ['g1/c1/a.mp4'] }]);
    expect([...store.records!]).toEqual(['g1/c1/b.mp4']);
  });

  it('REC-R12: remove 실패 시 행을 done 처리하지 않고 markFailed', async () => {
    const { storage } = fakeStorage({ records: ['g1/a.mp4'] }, { removeError: 'boom' });
    const done: number[] = [];
    const failed: { id: number; error: string }[] = [];
    const result = await runPurge({
      fetchPending: async () => [row({ id: 7, path: 'g1/a.mp4', is_prefix: false })],
      markDone: async (id) => void done.push(id),
      markStarted: async () => {},
      markFailed: async (id, error) => void failed.push({ id, error }),
      isReferenced: async () => false,
      storage,
    });
    expect(result).toEqual({ done: 0, failed: 1 });
    expect(done).toEqual([]);
    expect(failed).toEqual([{ id: 7, error: 'boom' }]);
  });

  it('CHL-R12: 없는 파일 삭제는 성공으로 봄', async () => {
    const { storage } = fakeStorage({ records: [] });
    expect(await purgeRow(storage, row({ path: 'g1/none.mp4', is_prefix: false }))).toEqual({ ok: true });
  });

  it('GRP-R14: runPurge는 성공 행만 done, limit을 fetchPending에 넘김', async () => {
    const { storage } = fakeStorage({ records: ['g1/a.mp4'] });
    const done: number[] = [];
    let seenLimit = 0;
    const result = await runPurge(
      {
        fetchPending: async (limit) => {
          seenLimit = limit;
          return [row({ id: 1 }), row({ id: 2, path: 'g2/', bucket: 'avatars' })];
        },
        markDone: async (id) => void done.push(id),
        markStarted: async () => {},
        markFailed: async () => {},
        isReferenced: async () => false,
        storage,
      },
      5,
    );
    expect(seenLimit).toBe(5);
    expect(result).toEqual({ done: 2, failed: 0 });
    expect(done).toEqual([1, 2]);
  });

  it('GRP-R14: runPurge 기본 limit은 50', async () => {
    const { storage } = fakeStorage({});
    let seenLimit = 0;
    await runPurge({
      fetchPending: async (l) => ((seenLimit = l), []),
      markDone: async () => {},
      markStarted: async () => {},
      markFailed: async () => {},
      isReferenced: async () => false,
      storage,
    });
    expect(seenLimit).toBe(50);
  });

  it('GRP-R14: list 실패·Error 아닌 예외도 짧은 오류 문구로 실패 처리', async () => {
    const storage: StorageLike = {
      list: async () => {
        throw 'x'.repeat(500);
      },
      remove: async () => {},
    };
    const r = await purgeRow(storage, row({}));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeLessThanOrEqual(200);
  });

  it('GRP-R14: runPurge는 markDone이 던져도 다른 행을 계속 처리', async () => {
    const { storage } = fakeStorage({ records: [] });
    const failed: number[] = [];
    const result = await runPurge({
      fetchPending: async () => [row({ id: 1 }), row({ id: 2 })],
      markDone: async (id) => {
        if (id === 1) throw new Error('db');
      },
      markStarted: async () => {},
      markFailed: async (id) => void failed.push(id),
      isReferenced: async () => false,
      storage,
    });
    expect(result).toEqual({ done: 1, failed: 1 });
    expect(failed).toEqual([1]);
  });
});

describe('지우기 직전 다시 확인(#327)', () => {
  const deps = (storage: StorageLike, referenced: (bucket: string, path: string) => Promise<boolean>) => {
    const log = { done: [] as number[], failed: [] as { id: number; error: string }[], checked: [] as string[] };
    return {
      log,
      deps: {
        fetchPending: async () => [] as DeletionRow[],
        markDone: async (id: number) => void log.done.push(id),
        markStarted: async () => {},
        markFailed: async (id: number, error: string) => void log.failed.push({ id, error }),
        isReferenced: async (bucket: string, path: string) => {
          log.checked.push(`${bucket}:${path}`);
          return referenced(bucket, path);
        },
        storage,
      },
    };
  };

  it('#327: 예약 뒤 행이 그 경로를 가리키게 되면 지우지 않고 예약을 끝냄', async () => {
    const { storage, store, calls } = fakeStorage({ records: ['g1/c1/a.mp4', 'g1/c1/b.mp4'] });
    const { deps: d, log } = deps(storage, async (_b, p) => p === 'g1/c1/a.mp4');
    d.fetchPending = async () => [
      row({ id: 1, path: 'g1/c1/a.mp4', is_prefix: false }),
      row({ id: 2, path: 'g1/c1/b.mp4', is_prefix: false }),
    ];
    expect(await runPurge(d)).toEqual({ done: 2, failed: 0 });
    expect(calls.remove).toEqual([{ bucket: 'records', paths: ['g1/c1/b.mp4'] }]);
    expect([...store.records!]).toEqual(['g1/c1/a.mp4']);
    expect(log.done).toEqual([1, 2]);
    expect(log.checked).toEqual(['records:g1/c1/a.mp4', 'records:g1/c1/b.mp4']);
  });

  it('#327: 확인이 실패하면 지우지 않고 실패로 남김', async () => {
    const { storage, calls } = fakeStorage({ records: ['g1/c1/a.mp4'] });
    const { deps: d, log } = deps(storage, async () => {
      throw new Error('referenced_check_failed');
    });
    d.fetchPending = async () => [row({ id: 3, path: 'g1/c1/a.mp4', is_prefix: false })];
    expect(await runPurge(d)).toEqual({ done: 0, failed: 1 });
    expect(calls.remove).toEqual([]);
    expect(log.done).toEqual([]);
    expect(log.failed).toEqual([{ id: 3, error: 'referenced_check_failed' }]);
  });

  it('#327: 폴더 통째 예약과 records가 아닌 버킷은 확인하지 않고 지움', async () => {
    const { storage, store } = fakeStorage({ records: ['g1/c1/a.mp4'], avatars: ['u1/avatar.jpg'] });
    const { deps: d, log } = deps(storage, async () => true);
    d.fetchPending = async () => [
      row({ id: 4, bucket: 'records', path: 'g1/', is_prefix: true }),
      row({ id: 5, bucket: 'avatars', path: 'u1/avatar.jpg', is_prefix: false }),
    ];
    expect(await runPurge(d)).toEqual({ done: 2, failed: 0 });
    expect(log.checked).toEqual([]);
    expect([...store.records!]).toEqual([]);
    expect([...store.avatars!]).toEqual([]);
  });
});

/** 가짜 storage_deletions 표: supabase-js 조회 체인(is·lt·order·limit)을 메모리에서 흉내 낸다. */
type QueueRow = DeletionRow & { attempts: number; done_at: string | null; last_error: string | null };
function fakeQueue(rows: QueueRow[]) {
  const table: PendingTable = {
    select() {
      let out = [...rows];
      const keys: { col: keyof QueueRow; asc: boolean }[] = [];
      const b = {
        is(col: string, v: null) {
          out = out.filter((r) => r[col as keyof QueueRow] === v);
          return b;
        },
        lt(col: string, v: number) {
          out = out.filter((r) => (r[col as keyof QueueRow] as number) < v);
          return b;
        },
        order(col: string, o?: { ascending?: boolean }) {
          keys.push({ col: col as keyof QueueRow, asc: o?.ascending ?? true });
          return b;
        },
        async limit(n: number) {
          const sorted = [...out].sort((x, y) => {
            for (const k of keys) {
              const d = (x[k.col] as number) - (y[k.col] as number);
              if (d !== 0) return k.asc ? d : -d;
            }
            return 0;
          });
          return {
            data: sorted.slice(0, n).map(({ id, bucket, path, is_prefix }) => ({ id, bucket, path, is_prefix })),
            error: null,
          };
        },
      };
      return b;
    },
  };
  const byId = (id: number) => rows.find((r) => r.id === id)!;
  return {
    table,
    rows,
    deps: (storage: StorageLike) => ({
      fetchPending: (limit: number) => fetchPendingRows(table, limit),
      markDone: async (id: number) => void (byId(id).done_at = 'now'),
      markStarted: async (id: number) => void (byId(id).attempts += 1),
      markFailed: async (id: number, error: string) => void (byId(id).last_error = error),
      isReferenced: async () => false,
      storage,
    }),
  };
}
const qrow = (id: number, attempts: number, over: Partial<QueueRow> = {}): QueueRow => ({
  ...row({ id, path: `g${id}/a.mp4`, is_prefix: false }),
  attempts,
  done_at: null,
  last_error: null,
  ...over,
});

describe('삭제 대기열 고르기', () => {
  it('GRP-R14: fetchPending은 attempts가 적은 행부터 고름', async () => {
    // 앞쪽(id 작은) 행 3개가 실패를 거듭해도 뒤의 새 행이 먼저 나온다. 끝난 행·상한(10)에 닿은 행은 빠진다.
    const q = fakeQueue([
      qrow(1, 3),
      qrow(2, 5),
      qrow(3, 3),
      qrow(4, 0),
      qrow(5, 0, { done_at: 'x' }),
      qrow(6, 10),
      qrow(7, 1),
    ]);
    expect((await fetchPendingRows(q.table, 10)).map((r) => r.id)).toEqual([4, 7, 1, 3, 2]);
    expect((await fetchPendingRows(q.table, 2)).map((r) => r.id)).toEqual([4, 7]);
  });

  it('GRP-R14: 처리 전에 attempts를 올려 중간에 끊긴 행도 다음 실행에서 뒤로 밀림', async () => {
    const q = fakeQueue([qrow(1, 0), qrow(2, 0)]);
    // 첫 실행: 1번 행 처리 중에 함수가 끊긴다(remove가 끝나지 않음). runPurge는 끝나지 않는다.
    const hanging: StorageLike = { list: async () => [], remove: () => new Promise<void>(() => {}) };
    void runPurge(q.deps(hanging), 1);
    await new Promise((r) => setTimeout(r, 0));
    expect(q.rows[0]).toMatchObject({ id: 1, attempts: 1, done_at: null });
    // 다음 실행은 끊긴 1번이 아니라 2번부터 처리한다.
    const { storage, calls } = fakeStorage({ records: ['g2/a.mp4'] });
    expect(await runPurge(q.deps(storage), 1)).toEqual({ done: 1, failed: 0 });
    expect(calls.remove).toEqual([{ bucket: 'records', paths: ['g2/a.mp4'] }]);
    expect(q.rows[1]).toMatchObject({ id: 2, attempts: 1, done_at: 'now' });
  });

  it('GRP-R14: 실패해도 attempts는 처리 시작 때 한 번만 오르고 오류 문구만 남김', async () => {
    const q = fakeQueue([qrow(1, 2)]);
    const { storage } = fakeStorage({ records: ['g1/a.mp4'] }, { removeError: 'boom' });
    expect(await runPurge(q.deps(storage))).toEqual({ done: 0, failed: 1 });
    expect(q.rows[0]).toMatchObject({ attempts: 3, last_error: 'boom', done_at: null });
  });

  it('GRP-R14: 처리 시작 표시가 실패하면 그 행은 지우지 않고 실패로 셈', async () => {
    const { storage, calls } = fakeStorage({ records: ['g1/a.mp4'] });
    const failed: number[] = [];
    const result = await runPurge({
      fetchPending: async () => [row({ id: 1, path: 'g1/a.mp4', is_prefix: false })],
      markDone: async () => {},
      markStarted: async () => {
        throw new Error('db');
      },
      markFailed: async (id) => void failed.push(id),
      isReferenced: async () => false,
      storage,
    });
    expect(result).toEqual({ done: 0, failed: 1 });
    expect(calls.remove).toEqual([]);
    expect(failed).toEqual([1]);
  });
});

describe('handlePurge', () => {
  const deps = (calls: string[]) => ({
    fetchPending: async () => (calls.push('fetch'), []),
    markDone: async () => {},
    markStarted: async () => {},
    markFailed: async () => {},
    isReferenced: async () => false,
    storage: fakeStorage({}).storage,
  });

  it('GRP-R14: Authorization이 틀리면 401이고 DB를 읽지 않음', async () => {
    const calls: string[] = [];
    expect(await handlePurge(null, 's', deps(calls))).toEqual({ status: 401 });
    expect(await handlePurge('Bearer wrong', 's', deps(calls))).toEqual({ status: 401 });
    expect(await handlePurge('Bearer ', '', deps(calls))).toEqual({ status: 401 });
    expect(calls).toEqual([]);
  });

  it('GRP-R14: 맞는 secret이면 200과 처리 수', async () => {
    const calls: string[] = [];
    expect(await handlePurge('Bearer s', 's', deps(calls))).toEqual({ status: 200, body: { done: 0, failed: 0 } });
    expect(calls).toEqual(['fetch']);
  });
});
