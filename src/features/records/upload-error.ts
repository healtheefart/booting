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

// Storage는 JWT 만료를 400 같은 상태에 담고 statusCode에 401·403을 따로 줄 수 있다. statusCode를 먼저 본다.
// 인증 만료는 영구 거부가 아니라 세션을 갱신한 뒤 다시 시도할 일이다.
const JWT_PROBLEM = /jwt|exp claim|token.*expired/i;

export function storageError(error: StorageLike): Error {
  const message = messageOf(error);
  if (JWT_PROBLEM.test(message)) return Object.assign(new Error(message), { status: 401 });
  let status: number | null = null;
  if (typeof error.statusCode === 'string' && /^\d+$/.test(error.statusCode)) status = Number(error.statusCode);
  else if (typeof error.status === 'number') status = error.status;
  if (status === null) return new TypeError(message);
  return Object.assign(new Error(message), { status });
}
