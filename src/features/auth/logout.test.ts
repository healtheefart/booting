import { performLogout } from './logout';

function setup(opts: { signOutError?: 'throw' | 'result'; clearQueueFails?: boolean } = {}) {
  const calls: string[] = [];
  let queueDone = false;
  const deps = {
    clearQueue: jest.fn(async () => {
      calls.push('clearQueue:start');
      await new Promise((r) => setImmediate(r));
      if (opts.clearQueueFails) throw new Error('queue');
      queueDone = true;
      calls.push('clearQueue:end');
    }),
    signOut: jest.fn(async () => {
      calls.push(`signOut:queueDone=${queueDone}`);
      if (opts.signOutError === 'throw') throw new TypeError('Network request failed');
      return { error: opts.signOutError === 'result' ? new Error('net') : null };
    }),
    signOutLocal: jest.fn(async () => {
      calls.push('signOutLocal');
      return { error: null };
    }),
    clearQueryCache: jest.fn(() => {
      calls.push('clearQueryCache');
    }),
    resetStores: jest.fn(() => {
      calls.push('resetStores');
    }),
  };
  return { deps, calls };
}

describe('performLogout', () => {
  it('AUTH-R9: 대기열 정리 → signOut → 쿼리 캐시 → 스토어 순서로 한다', async () => {
    const t = setup();
    await performLogout(t.deps);
    expect(t.calls).toEqual([
      'clearQueue:start',
      'clearQueue:end',
      'signOut:queueDone=true',
      'clearQueryCache',
      'resetStores',
    ]);
    expect(t.deps.signOutLocal).not.toHaveBeenCalled();
  });

  it('AUTH-R9: signOut 네트워크 호출이 던져도 로컬 로그아웃을 끝낸다', async () => {
    const t = setup({ signOutError: 'throw' });
    await performLogout(t.deps);
    expect(t.calls).toEqual([
      'clearQueue:start',
      'clearQueue:end',
      'signOut:queueDone=true',
      'signOutLocal',
      'clearQueryCache',
      'resetStores',
    ]);
  });

  it('AUTH-R9: signOut이 오류를 돌려줘도 로컬 세션을 지운다', async () => {
    const t = setup({ signOutError: 'result' });
    await performLogout(t.deps);
    expect(t.deps.signOutLocal).toHaveBeenCalledTimes(1);
    expect(t.deps.clearQueryCache).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R9: 대기열 정리가 실패하면 로그아웃을 진행하지 않고 오류를 올린다', async () => {
    const t = setup({ clearQueueFails: true });
    await expect(performLogout(t.deps)).rejects.toThrow('queue');
    expect(t.deps.signOut).not.toHaveBeenCalled();
    expect(t.deps.resetStores).not.toHaveBeenCalled();
  });
});
