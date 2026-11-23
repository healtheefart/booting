import type { ErrorClass } from './types';

// 재시도 규칙(REC-R14, ADR-0009).
// - 일시 실패: 네트워크 오류, 5xx, 401(인증 만료), 408, 429 → 지수 백오프 + full jitter(최대 15분), Retry-After가 있으면 그 값
// - 영구 실패: DB 트리거 오류(P0001, message가 오류 코드. 예: record_limit_reached, invalid_media_path)와
//   그 밖의 4xx(403 RLS 거부 포함) → 다시 시도하지 않음
// - 모르는 오류는 일시 실패로 본다. 온라인에서 10회 실패하면 멈추고 사용자에게 "다시 시도/삭제"를 보여 준다.

export const MAX_DELAY_MS = 15 * 60_000;
const BASE_DELAY_MS = 1000;

type ErrorLike = { status?: unknown; code?: unknown; message?: unknown; headers?: unknown };

function header(headers: unknown, name: string): string | null {
  if (typeof headers !== 'object' || headers === null) return null;
  const h = headers as { get?: unknown } & Record<string, unknown>;
  if (typeof h.get === 'function') {
    const v: unknown = (h.get as (n: string) => unknown)(name);
    return typeof v === 'string' ? v : null;
  }
  const key = Object.keys(h).find((k) => k.toLowerCase() === name.toLowerCase());
  const v = key === undefined ? undefined : h[key];
  return typeof v === 'string' ? v : null;
}

function retryAfterMs(headers: unknown): number | undefined {
  const raw = header(headers, 'retry-after');
  if (raw === null || !/^\s*\d+\s*$/.test(raw)) return undefined;
  return Number(raw) * 1000;
}

export function classifyError(err: unknown): ErrorClass {
  if (err instanceof TypeError) return { kind: 'transient' };
  if (typeof err !== 'object' || err === null) return { kind: 'transient' };
  const e = err as ErrorLike;

  if (e.code === 'P0001') {
    return typeof e.message === 'string' && e.message !== ''
      ? { kind: 'permanent', code: e.message }
      : { kind: 'permanent' };
  }

  if (typeof e.status === 'number') {
    const s = e.status;
    // 401은 인증(세션) 만료라 세션을 갱신한 뒤 다시 시도한다. 403(RLS 거부)은 영구 실패로 둔다.
    if (s === 401 || s === 408 || s === 429 || s >= 500) {
      const after = retryAfterMs(e.headers);
      return after === undefined ? { kind: 'transient' } : { kind: 'transient', retryAfterMs: after };
    }
    if (s >= 400 && s < 500) return { kind: 'permanent' };
  }
  return { kind: 'transient' };
}

export function nextDelayMs(attempts: number, random: () => number): number {
  return Math.floor(random() * Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempts));
}
