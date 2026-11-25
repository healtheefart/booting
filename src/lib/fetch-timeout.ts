// 요청 시간 제한(REC-R14, core-beliefs 11).
// 와이파이 ↔ 셀룰러로 네트워크가 바뀌면 끊긴 연결로 보낸 요청이 응답 없이 남을 수 있다(에뮬레이터 확인 M1-T16-S3).
// 그러면 화면은 '불러오고 있어요'에서, 업로드 대기열은 그 작업에서 멈춘다. 시간이 지나면 요청을 끊고
// 네트워크 오류(TypeError)로 실패시켜 쿼리 재시도와 대기열 재시도 규칙(일시 실패)이 이어받게 한다.

/** 2~5초 영상(약 1.3MB)을 느린 망에서 올려도 남는 여유 */
export const REQUEST_TIMEOUT_MS = 60_000;

export function withTimeout(base: typeof fetch, timeoutMs: number = REQUEST_TIMEOUT_MS): typeof fetch {
  return (input, init) => {
    const ctrl = new AbortController();
    const outer = init?.signal;
    const onOuterAbort = () => ctrl.abort(outer?.reason);
    if (outer?.aborted) ctrl.abort(outer.reason);
    else outer?.addEventListener('abort', onOuterAbort);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const timedOut = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        // 먼저 실패시키고 나서 끊는다(끊어서 생긴 AbortError가 먼저 이기지 않게).
        reject(new TypeError(`요청 시간 초과(${timeoutMs}ms)`));
        ctrl.abort();
      }, timeoutMs);
    });
    // 시간 초과로 끝나도 base 쪽 거부가 처리되지 않은 채 남지 않게 한다.
    const request = base(input, { ...init, signal: ctrl.signal });
    request.catch(() => undefined);

    return Promise.race([request, timedOut]).finally(() => {
      if (timer !== null) clearTimeout(timer);
      outer?.removeEventListener('abort', onOuterAbort);
    });
  };
}
