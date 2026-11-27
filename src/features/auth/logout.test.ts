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

// M2: 이 기기 푸시 토큰 지우기(AUTH-R9). 대기열 정리 뒤, signOut 전에 지운다(세션이 있어야 RLS delete가 된다).
function setupPush(opts: { token?: string | null; deleteFails?: boolean; remember?: boolean } = {}) {
  const base = setup();
  const calls = base.calls;
  const deps = {
    ...base.deps,
    deviceToken: jest.fn(async () => {
      calls.push('deviceToken');
      const token = opts.token === undefined ? 'ExponentPushToken[me]' : opts.token;
      return token === null ? null : { userId: 'u-me', token };
    }),
    deleteToken: jest.fn(async (t: string) => {
      calls.push(`deleteToken:${t}`);
      if (opts.deleteFails) throw new TypeError('Network request failed');
    }),
    clearStoredToken: jest.fn(async () => {
      calls.push('clearStoredToken');
    }),
    report: jest.fn((_e: unknown) => {
      calls.push('report');
    }),
    // #103: 토큰 삭제가 실패하면 기기 '지울 목록'에 남긴다(다음에 앱을 열 때 forget_push_token으로 지움)
    rememberToken: opts.remember
      ? jest.fn(async (e: { userId: string; token: string }) => {
          calls.push(`rememberToken:${e.userId}:${e.token}`);
        })
      : undefined,
  };
  return { deps, calls };
}

describe('performLogout(푸시 토큰)', () => {
  it('AUTH-R9: 순서 확인', async () => {
    const t = setupPush();
    await performLogout(t.deps);
    expect(t.calls).toEqual([
      'clearQueue:start',
      'clearQueue:end',
      'deviceToken',
      'deleteToken:ExponentPushToken[me]',
      'signOut:queueDone=true',
      'clearQueryCache',
      'resetStores',
      'clearStoredToken',
    ]);
    expect(t.deps.report).not.toHaveBeenCalled();
  });

  it('AUTH-R9: deleteToken이 네트워크 오류여도 signOut까지 진행하고 report 1번', async () => {
    const t = setupPush({ deleteFails: true });
    await performLogout(t.deps);
    expect(t.deps.report).toHaveBeenCalledTimes(1);
    expect(t.deps.report.mock.calls[0]![0]).toBeInstanceOf(TypeError);
    expect(t.calls).toEqual([
      'clearQueue:start',
      'clearQueue:end',
      'deviceToken',
      'deleteToken:ExponentPushToken[me]',
      'report',
      'signOut:queueDone=true',
      'clearQueryCache',
      'resetStores',
      'clearStoredToken',
    ]);
  });

  it('AUTH-R9: 토큰이 없으면 deleteToken을 부르지 않음', async () => {
    const t = setupPush({ token: null });
    await performLogout(t.deps);
    expect(t.deps.deleteToken).not.toHaveBeenCalled();
    expect(t.deps.report).not.toHaveBeenCalled();
    expect(t.deps.signOut).toHaveBeenCalledTimes(1);
    expect(t.deps.clearStoredToken).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R9: 저장 토큰 읽기·지우기가 실패해도 로그아웃을 끝내고 report', async () => {
    const t = setupPush();
    t.deps.deviceToken.mockRejectedValueOnce(new Error('store'));
    t.deps.clearStoredToken.mockRejectedValueOnce(new Error('store'));
    await performLogout(t.deps);
    expect(t.deps.deleteToken).not.toHaveBeenCalled();
    expect(t.deps.report).toHaveBeenCalledTimes(2);
    expect(t.deps.resetStores).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R9: 토큰 삭제가 실패하면 지울 목록에 (사용자, 토큰)을 남기고 로그아웃은 끝까지 진행', async () => {
    const t = setupPush({ deleteFails: true, remember: true });
    await performLogout(t.deps);
    expect(t.calls).toEqual([
      'clearQueue:start',
      'clearQueue:end',
      'deviceToken',
      'deleteToken:ExponentPushToken[me]',
      'report',
      'rememberToken:u-me:ExponentPushToken[me]',
      'signOut:queueDone=true',
      'clearQueryCache',
      'resetStores',
      'clearStoredToken',
    ]);
    expect(t.deps.report).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R9: 토큰 삭제가 성공하면 지울 목록에 남기지 않음', async () => {
    const t = setupPush({ remember: true });
    await performLogout(t.deps);
    expect(t.deps.rememberToken).not.toHaveBeenCalled();
    expect(t.deps.signOut).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R9: 지울 목록에 남기기가 실패해도 로그아웃을 끝내고 report', async () => {
    const t = setupPush({ deleteFails: true, remember: true });
    t.deps.rememberToken!.mockRejectedValueOnce(new Error('store'));
    await performLogout(t.deps);
    expect(t.deps.report).toHaveBeenCalledTimes(2);
    expect(t.deps.resetStores).toHaveBeenCalledTimes(1);
    expect(t.deps.clearStoredToken).toHaveBeenCalledTimes(1);
  });
});
