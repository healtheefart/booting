/**
 * storage_deletions 처리 순수 로직(Deno·Node 공용). Storage·DB는 deps로 받아 Jest에서 가짜로 바꾼다.
 */
import { isAuthorized } from './auth.ts';

export type DeletionRow = { id: number; bucket: string; path: string; is_prefix: boolean };

/** `id === null`이면 폴더(Supabase Storage list의 규칙) */
export type StorageLike = {
  list(
    bucket: string,
    prefix: string,
    opts: { limit: number; offset: number },
  ): Promise<{ name: string; id: string | null }[]>;
  remove(bucket: string, paths: string[]): Promise<void>;
};

const PAGE = 100;
const REMOVE_BATCH = 100;
const ERROR_MAX = 200;

/** prefix 아래 모든 파일 경로(폴더는 재귀로 내려간다). list는 100개씩 페이지로 읽는다. */
export async function listRecursive(storage: StorageLike, bucket: string, prefix: string): Promise<string[]> {
  const dir = prefix.replace(/\/+$/, '');
  const files: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await storage.list(bucket, dir, { limit: PAGE, offset });
    for (const item of page) {
      const full = dir === '' ? item.name : `${dir}/${item.name}`;
      if (item.id === null) files.push(...(await listRecursive(storage, bucket, full)));
      else files.push(full);
    }
    if (page.length < PAGE) return files;
  }
}

// 비밀 값이 섞이지 않게 짧게 자른 오류 문구만 저장한다.
function shortError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.slice(0, ERROR_MAX);
}

/** 행 하나를 처리한다. 없는 파일 삭제는 Storage가 오류 없이 넘어가므로 성공이다. */
export async function purgeRow(
  storage: StorageLike,
  row: DeletionRow,
): Promise<{ ok: true } | { ok: false; error: string }> {
  // 빈 접두사는 버킷 전체 삭제가 되므로 지우지 않는다.
  if (row.is_prefix && row.path.replace(/\/+$/, '') === '') return { ok: false, error: 'empty_prefix' };
  try {
    const paths = row.is_prefix ? await listRecursive(storage, row.bucket, row.path) : [row.path];
    for (let i = 0; i < paths.length; i += REMOVE_BATCH) {
      await storage.remove(row.bucket, paths.slice(i, i + REMOVE_BATCH));
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: shortError(e) };
  }
}

/** 한 행에 시도할 최대 횟수. 넘긴 행은 고르지 않는다(출시 후 점검 대상). */
export const MAX_ATTEMPTS = 10;

/** supabase-js 조회 체인 가운데 대기 행 고르기에 쓰는 부분 */
type PendingBuilder = {
  is(column: string, value: null): PendingBuilder;
  lt(column: string, value: number): PendingBuilder;
  order(column: string, options?: { ascending?: boolean }): PendingBuilder;
  limit(n: number): PromiseLike<{ data: unknown[] | null; error: unknown }>;
};
export type PendingTable = { select(columns: string): PendingBuilder };

/**
 * 처리할 행을 고른다(GRP-R14). 끝나지 않았고 시도가 상한 아래인 행 가운데 시도가 적은 행부터, 같으면 id 순.
 * 실패를 거듭하는 앞쪽 행이 대기열 전체를 막지 않게 한다.
 */
export async function fetchPendingRows(table: PendingTable, limit: number): Promise<DeletionRow[]> {
  const { data, error } = await table
    .select('id, bucket, path, is_prefix')
    .is('done_at', null)
    .lt('attempts', MAX_ATTEMPTS)
    .order('attempts', { ascending: true })
    .order('id', { ascending: true })
    .limit(limit);
  if (error) throw new Error('fetch_pending_failed');
  return (data ?? []) as DeletionRow[];
}

export type PurgeDeps = {
  fetchPending(limit: number): Promise<DeletionRow[]>;
  markDone(id: number): Promise<void>;
  /** 처리 시작 전에 attempts를 1 올린다. 처리 중 함수가 끊겨도 그 행은 다음 실행에서 뒤로 밀린다. */
  markStarted(id: number): Promise<void>;
  /** 실패 오류 문구만 남긴다(attempts는 markStarted가 이미 올렸다). */
  markFailed(id: number, error: string): Promise<void>;
  /**
   * records 버킷 단건 경로를 지우기 직전에 그 경로를 가리키는 기록·쪽지 답장 행이 있는지 다시 본다(#327).
   * 예약과 삭제 사이에 저장된 파일을 지우지 않기 위해서다. 실패하면 던진다(그 행은 지우지 않는다).
   */
  isReferenced(bucket: string, path: string): Promise<boolean>;
  storage: StorageLike;
};

/** 대기 행을 처리한다. 한 행의 실패는 다른 행을 막지 않고, 실패한 행은 done 처리하지 않는다. */
export async function runPurge(deps: PurgeDeps, limit = 50): Promise<{ done: number; failed: number }> {
  const rows = await deps.fetchPending(limit);
  let done = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      await deps.markStarted(row.id);
    } catch (e) {
      // 시도 횟수를 못 올렸으면 지우지 않는다(끊기면 같은 행이 계속 맨 앞에 남는다)
      await deps.markFailed(row.id, shortError(e)).catch(() => {});
      failed++;
      continue;
    }
    let r: { ok: true } | { ok: false; error: string };
    try {
      // 예약 뒤 행이 그 경로를 가리키게 됐으면 지우지 않고 예약을 끝낸다(#327). 폴더 통째 예약은 방·챌린지 삭제라 보지 않는다.
      // 확인과 remove 사이의 아주 짧은 틈은 남는다(그 사이 저장한 본인 파일만 해당).
      const keep = row.bucket === 'records' && !row.is_prefix && (await deps.isReferenced(row.bucket, row.path));
      r = keep ? { ok: true } : await purgeRow(deps.storage, row);
    } catch (e) {
      r = { ok: false, error: shortError(e) };
    }
    try {
      if (r.ok) {
        await deps.markDone(row.id);
        done++;
        continue;
      }
      await deps.markFailed(row.id, r.error);
    } catch (e) {
      await deps.markFailed(row.id, shortError(e)).catch(() => {});
    }
    failed++;
  }
  return { done, failed };
}

/** 호출 인증 후 runPurge. Authorization이 `Bearer <secret>`이 아니면 401(처리 안 함). */
export async function handlePurge(
  authHeader: string | null,
  secret: string,
  deps: PurgeDeps,
): Promise<{ status: 200; body: { done: number; failed: number } } | { status: 401 }> {
  if (!isAuthorized(authHeader, secret)) return { status: 401 };
  return { status: 200, body: await runPurge(deps) };
}
