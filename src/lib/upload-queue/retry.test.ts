import { classifyError, nextDelayMs } from './retry';

const httpError = (status: number, headers?: Record<string, string>) =>
  Object.assign(new Error(`http ${status}`), { status, headers });

describe('classifyError', () => {
  it('REC-R14: 5xx·408·429·TypeError transient', () => {
    expect(classifyError(httpError(500)).kind).toBe('transient');
    expect(classifyError(httpError(503)).kind).toBe('transient');
    expect(classifyError(httpError(408)).kind).toBe('transient');
    expect(classifyError(httpError(429)).kind).toBe('transient');
    expect(classifyError(new TypeError('Network request failed')).kind).toBe('transient');
  });

  it('REC-R14: P0001 record_limit_reached permanent', () => {
    const pg = { code: 'P0001', message: 'record_limit_reached', details: null, hint: null };
    expect(classifyError(pg)).toEqual({ kind: 'permanent', code: 'record_limit_reached' });
  });

  it('REC-R14: P0001은 HTTP 상태가 함께 와도 permanent', () => {
    const pg = Object.assign(httpError(400), { code: 'P0001', message: 'record_too_old' });
    expect(classifyError(pg)).toEqual({ kind: 'permanent', code: 'record_too_old' });
  });

  it('REC-R14: 그 밖의 4xx는 permanent', () => {
    expect(classifyError(httpError(400)).kind).toBe('permanent');
    expect(classifyError(httpError(403)).kind).toBe('permanent');
    expect(classifyError(httpError(413)).kind).toBe('permanent');
  });

  it('REC-R14: 401은 transient, 403은 permanent', () => {
    // 401: 세션(토큰) 만료 → 세션 갱신 뒤 다시 시도. 403: RLS 거부(그룹을 나감 등) → 다시 해도 안 됨.
    expect(classifyError(httpError(401)).kind).toBe('transient');
    expect(classifyError(httpError(403)).kind).toBe('permanent');
  });

  it('REC-R14: P0001 invalid_media_path permanent', () => {
    const pg = { code: 'P0001', message: 'invalid_media_path', details: null, hint: null };
    expect(classifyError(pg)).toEqual({ kind: 'permanent', code: 'invalid_media_path' });
  });

  it("REC-R14: Retry-After '120' → 120000ms", () => {
    expect(classifyError(httpError(429, { 'Retry-After': '120' }))).toEqual({
      kind: 'transient',
      retryAfterMs: 120000,
    });
  });

  it('REC-R14: Retry-After는 Headers 객체(get)와 소문자 이름도 읽는다', () => {
    const headers = { get: (n: string) => (n.toLowerCase() === 'retry-after' ? '3' : null) };
    expect(classifyError(Object.assign(new Error('x'), { status: 503, headers })).retryAfterMs).toBe(3000);
    expect(classifyError(httpError(503, { 'retry-after': '5' })).retryAfterMs).toBe(5000);
  });

  it('REC-R14: 숫자가 아닌 Retry-After는 무시한다', () => {
    expect(classifyError(httpError(503, { 'Retry-After': 'soon' })).retryAfterMs).toBeUndefined();
  });

  it('REC-R14: 알 수 없는 오류는 transient(온라인 10회 실패 뒤 멈춤으로 이어짐)', () => {
    expect(classifyError(new Error('???')).kind).toBe('transient');
    expect(classifyError('x').kind).toBe('transient');
  });
});

describe('nextDelayMs', () => {
  it('REC-R14: full jitter = floor(random × min(15분, 1초 × 2^attempts))', () => {
    expect(nextDelayMs(1, () => 0.5)).toBe(1000);
    expect(nextDelayMs(3, () => 0.25)).toBe(2000);
    expect(nextDelayMs(0, () => 0)).toBe(0);
  });

  it('REC-R14: 지연 상한 15분(attempts 20, random 0.999)', () => {
    expect(nextDelayMs(20, () => 0.999)).toBe(Math.floor(0.999 * 15 * 60_000));
    expect(nextDelayMs(20, () => 0.999)).toBeLessThan(15 * 60_000);
  });
});
