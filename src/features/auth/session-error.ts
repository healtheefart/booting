// 세션 갱신 실패 가운데 "다시 로그인해야 하는 것"만 고른다(AUTH-R8).
// 네트워크 오류는 세션을 지우지 않는다. 오프라인에서 앱을 열 때마다 로그아웃되면 안 된다.

const CLEAR_STATUSES = new Set([400, 401]);
const CLEAR_CODES = new Set(['invalid_grant', 'refresh_token_not_found']);

export function shouldClearSession(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as { name?: unknown; status?: unknown; code?: unknown };
  if (e.name !== 'AuthApiError') return false;
  if (typeof e.status === 'number' && CLEAR_STATUSES.has(e.status)) return true;
  return typeof e.code === 'string' && CLEAR_CODES.has(e.code);
}
