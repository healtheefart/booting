import { shouldClearSession } from './session-error';

function authApiError(status: number, code?: string): Error {
  const e = new Error('auth') as Error & { status: number; code?: string };
  e.name = 'AuthApiError';
  e.status = status;
  if (code) e.code = code;
  return e;
}

describe('shouldClearSession', () => {
  it('AUTH-R8: AuthApiError 400·401은 세션을 지운다', () => {
    expect(shouldClearSession(authApiError(400))).toBe(true);
    expect(shouldClearSession(authApiError(401))).toBe(true);
  });

  it('AUTH-R8: invalid_grant·refresh_token_not_found 코드는 세션을 지운다', () => {
    expect(shouldClearSession(authApiError(403, 'invalid_grant'))).toBe(true);
    expect(shouldClearSession(authApiError(403, 'refresh_token_not_found'))).toBe(true);
  });

  it("AUTH-R8: TypeError('Network request failed')는 세션 유지", () => {
    expect(shouldClearSession(new TypeError('Network request failed'))).toBe(false);
  });

  it('AUTH-R8: 재시도 가능한 네트워크 오류와 서버 5xx는 세션 유지', () => {
    const retryable = Object.assign(new Error('fetch failed'), { name: 'AuthRetryableFetchError', status: 0 });
    expect(shouldClearSession(retryable)).toBe(false);
    expect(shouldClearSession(authApiError(500))).toBe(false);
  });

  it('AUTH-R8: AuthApiError가 아니면 status가 401이어도 세션 유지', () => {
    expect(shouldClearSession({ status: 401 })).toBe(false);
    expect(shouldClearSession(null)).toBe(false);
    expect(shouldClearSession('invalid_grant')).toBe(false);
  });
});
