import type { MergeErrorCode } from './types';

// 실행기가 내려받기 실패를 감쌀 때 쓰는 코드. 메시지에 서명 URL을 넣지 않는다.
export const DOWNLOAD_FAILED_CODE = 'E_DOWNLOAD_FAILED';

const field = (err: unknown, key: string): unknown =>
  typeof err === 'object' && err !== null ? (err as Record<string, unknown>)[key] : undefined;

/**
 * 서명 URL이 만료·거부된 내려받기인지. 내려받기 어댑터는 HTTP 403이면
 * `status: 403`(숫자)을 가진 오류로 거부해야 한다. 메시지 문자열은 보지 않는다(오탐 방지).
 */
export const isHttp403 = (err: unknown): boolean => field(err, 'status') === 403;

// 네이티브 합치기 모듈의 거부 코드(err.code)와 내려받기 오류를 앱 오류 코드로 바꾼다.
export function classifyMergeError(err: unknown): MergeErrorCode {
  const code = field(err, 'code');
  if (code === 'E_NO_SPACE') return 'no_space';
  if (code === 'E_MERGE_FAILED') return 'merge_failed';
  if (code === DOWNLOAD_FAILED_CODE || isHttp403(err)) return 'download_failed';
  return 'unknown';
}
