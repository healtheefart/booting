import { classifyError } from '@/src/lib/upload-queue';
import { postgrestError, storageError } from './upload-error';

describe('postgrestError', () => {
  it('REC-R14: 트리거 오류(P0001)는 코드를 담은 영구 실패로 분류된다', () => {
    const e = postgrestError({ code: 'P0001', message: 'record_limit_reached' }, 400);
    expect(classifyError(e)).toEqual({ kind: 'permanent', code: 'record_limit_reached' });
  });

  it('REC-R14: P0001은 상태 코드가 달라도 영구 실패', () => {
    expect(classifyError(postgrestError({ code: 'P0001', message: 'invalid_values' }, 500))).toEqual({
      kind: 'permanent',
      code: 'invalid_values',
    });
  });

  it('REC-R14: 403(RLS 거부)은 코드 없는 영구 실패', () => {
    expect(classifyError(postgrestError({ code: '42501', message: 'rls' }, 403))).toEqual({ kind: 'permanent' });
  });

  it('REC-R14: 401(인증 만료)·5xx·408·429는 일시 실패', () => {
    for (const status of [401, 408, 429, 500, 503]) {
      expect(classifyError(postgrestError({ code: '', message: 'x' }, status)).kind).toBe('transient');
    }
  });

  it('REC-R14: 네트워크 오류(status 0)는 일시 실패', () => {
    expect(classifyError(postgrestError({ code: '', message: 'TypeError: Network request failed' }, 0)).kind).toBe(
      'transient',
    );
  });

  it('REC-R14: 그 밖의 4xx는 영구 실패', () => {
    expect(classifyError(postgrestError({ code: '23505', message: 'dup' }, 409))).toEqual({ kind: 'permanent' });
  });
});

describe('storageError', () => {
  it('REC-R14: 403은 영구 실패, 401은 일시 실패', () => {
    expect(classifyError(storageError({ message: 'denied', status: 403 }))).toEqual({ kind: 'permanent' });
    expect(classifyError(storageError({ message: 'jwt expired', status: 401 })).kind).toBe('transient');
  });

  it('REC-R14: statusCode 문자열도 읽는다', () => {
    expect(classifyError(storageError({ message: 'big', statusCode: '413' }))).toEqual({ kind: 'permanent' });
    expect(classifyError(storageError({ message: 'down', statusCode: '503' })).kind).toBe('transient');
  });

  it('REC-R14: HTTP status보다 statusCode를 먼저 본다(Storage가 400으로 감싼 401 등)', () => {
    expect(classifyError(storageError({ message: 'x', status: 400, statusCode: '401' })).kind).toBe('transient');
    expect(classifyError(storageError({ message: 'x', status: 400, statusCode: '403' }))).toEqual({
      kind: 'permanent',
    });
    expect(classifyError(storageError({ message: 'x', status: 200, statusCode: '503' })).kind).toBe('transient');
  });

  it('REC-R14: JWT 만료 메시지는 상태와 상관없이 일시 실패(세션 갱신 뒤 재시도)', () => {
    expect(classifyError(storageError({ message: 'exp claim timestamp check failed', status: 400 })).kind).toBe(
      'transient',
    );
    expect(classifyError(storageError({ message: 'JWT expired', status: 403 })).kind).toBe('transient');
    expect(classifyError(storageError({ message: 'Invalid JWT', statusCode: '403' })).kind).toBe('transient');
  });

  it('REC-R14: 상태가 없으면(네트워크 끊김 등) 일시 실패', () => {
    expect(classifyError(storageError({ message: 'Network request failed' })).kind).toBe('transient');
    expect(classifyError(storageError({ message: 'x', statusCode: 'abc' })).kind).toBe('transient');
  });
});
