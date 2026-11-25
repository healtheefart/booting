// Supabase 오류를 대기열의 `classifyError`가 읽는 모양으로 바꾼다(REC-R14, ADR-0009).
// - 트리거 오류(P0001): `{ code: 'P0001', message: <오류 코드> }` → 영구 실패, 코드가 rejectCode가 된다.
// - HTTP 상태가 있으면 `{ status }` → 401·408·429·5xx는 일시, 403 등 그 밖의 4xx는 영구.
// - 상태가 없으면(네트워크 끊김) TypeError → 일시 실패.

type PostgrestLike = { code?: unknown; message?: unknown };
type StorageLike = { message?: unknown; status?: unknown; statusCode?: unknown };

const messageOf = (e: { message?: unknown }): string => (typeof e.message === 'string' ? e.message : '');

export function postgrestError(error: PostgrestLike, status: number): Error {
  if (error.code === 'P0001') return Object.assign(new Error(messageOf(error)), { code: 'P0001' });
  return Object.assign(new Error(messageOf(error)), { status });
}

export function storageError(error: StorageLike): Error {
  const status =
    typeof error.status === 'number'
      ? error.status
      : typeof error.statusCode === 'string' && /^\d+$/.test(error.statusCode)
        ? Number(error.statusCode)
        : null;
  if (status === null) return new TypeError(messageOf(error));
  return Object.assign(new Error(messageOf(error)), { status });
}
