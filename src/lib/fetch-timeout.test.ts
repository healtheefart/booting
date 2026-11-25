import { REQUEST_TIMEOUT_MS, withTimeout } from './fetch-timeout';

type FetchArgs = Parameters<typeof fetch>;

/** 응답하지 않는 fetch. 받은 signal이 끊기면 AbortError로 끝난다. */
function hangingFetch() {
  const calls: FetchArgs[] = [];
  const fn = jest.fn((...args: FetchArgs) => {
    calls.push(args);
    return new Promise<Response>((_resolve, reject) => {
      args[1]?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

describe('withTimeout', () => {
  afterEach(() => jest.useRealTimers());

  it('REC-R14: 시간 안에 온 응답은 그대로 돌려준다', async () => {
    const res = new Response('ok');
    const base = jest.fn(async () => res) as unknown as typeof fetch;
    await expect(withTimeout(base, 1000)('https://x.test/a', { method: 'POST' })).resolves.toBe(res);
  });

  it('REC-R14: 응답이 없으면 시간 제한 뒤 요청을 끊고 네트워크 오류(TypeError)로 실패한다(네트워크가 바뀐 뒤 끊긴 연결에서 무한 대기 방지)', async () => {
    jest.useFakeTimers();
    const { fn, calls } = hangingFetch();
    const p = withTimeout(fn, 5000)('https://x.test/a');
    const settled = jest.fn();
    p.catch(settled);
    jest.advanceTimersByTime(4999);
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    await expect(p).rejects.toBeInstanceOf(TypeError);
    expect(calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  it('REC-R14: 부른 쪽이 먼저 끊으면 그 중단을 그대로 따른다', async () => {
    const { fn, calls } = hangingFetch();
    const ctrl = new AbortController();
    const p = withTimeout(fn, 60_000)('https://x.test/a', { signal: ctrl.signal });
    ctrl.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  it('REC-R14: 기본 시간 제한은 60초다(2~5초 영상 업로드에 충분한 여유)', () => {
    expect(REQUEST_TIMEOUT_MS).toBe(60_000);
  });
});
