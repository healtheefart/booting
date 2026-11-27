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

export type PurgeDeps = {
  fetchPending(limit: number): Promise<DeletionRow[]>;
  markDone(id: number): Promise<void>;
  markFailed(id: number, error: string): Promise<void>;
  storage: StorageLike;
};

/** 대기 행을 처리한다. 한 행의 실패는 다른 행을 막지 않고, 실패한 행은 done 처리하지 않는다. */
export async function runPurge(deps: PurgeDeps, limit = 50): Promise<{ done: number; failed: number }> {
  const rows = await deps.fetchPending(limit);
  let done = 0;
  let failed = 0;
  for (const row of rows) {
    const r = await purgeRow(deps.storage, row);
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
