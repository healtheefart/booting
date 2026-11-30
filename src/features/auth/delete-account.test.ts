import { readAppleAuthorizationCode, requestAccountDeletion, type AccountDeletionDeps } from './delete-account';

function deps(over: Partial<AccountDeletionDeps> = {}) {
  const order: string[] = [];
  const d: AccountDeletionDeps = {
    provider: 'kakao',
    appleSignInAvailable: true,
    appleAuthorizationCode: async () => (order.push('apple'), { status: 'ok', code: 'code-1' }),
    invoke: async (body) => (order.push(`invoke:${JSON.stringify(body)}`), { error: null }),
    cleanup: async () => void order.push('cleanup'),
    report: () => void order.push('report'),
    ...over,
  };
  return { d, order };
}

describe('requestAccountDeletion', () => {
  it('SOC-R7: 삭제 요청 뒤 로그아웃 정리(세션·캐시·대기열)를 하고 deleted', async () => {
    const { d, order } = deps();
    await expect(requestAccountDeletion(d)).resolves.toEqual({ status: 'deleted' });
    expect(order).toEqual(['invoke:{}', 'cleanup']);
  });

  it('SOC-R7: Apple 사용자는 Apple 로그인을 한 번 더 해 authorizationCode를 보낸다', async () => {
    const { d, order } = deps({ provider: 'apple' });
    await expect(requestAccountDeletion(d)).resolves.toEqual({ status: 'deleted' });
    expect(order).toEqual(['apple', 'invoke:{"authorizationCode":"code-1"}', 'cleanup']);
  });

  it('SOC-R7: Apple 로그인을 할 수 없는 기기의 Apple 사용자는 재로그인 없이 삭제를 끝까지 진행', async () => {
    // 서버는 code가 없으면 토큰 철회만 건너뛰고 삭제는 끝까지 한다(ADR-0027)
    const { d, order } = deps({ provider: 'apple', appleSignInAvailable: false });
    await expect(requestAccountDeletion(d)).resolves.toEqual({ status: 'deleted' });
    expect(order).toEqual(['invoke:{}', 'cleanup']);
  });

  it('SOC-R7: Apple 재로그인을 취소하면 삭제를 시작하지 않는다', async () => {
    const { d, order } = deps({ provider: 'apple', appleAuthorizationCode: async () => ({ status: 'cancelled' }) });
    await expect(requestAccountDeletion(d)).resolves.toEqual({ status: 'cancelled' });
    expect(order).toEqual([]);
  });

  it('SOC-R7: Apple 재로그인이 실패하면 삭제를 시작하지 않고 error(다시 시도)', async () => {
    for (const appleAuthorizationCode of [
      async () => ({ status: 'error' }) as const,
      async () => {
        throw new Error('native');
      },
    ]) {
      const { d, order } = deps({ provider: 'apple', appleAuthorizationCode });
      await expect(requestAccountDeletion(d)).resolves.toEqual({ status: 'error' });
      expect(order).toEqual([]);
    }
  });

  it('SOC-R7: 삭제 요청이 실패하면 로그아웃하지 않고 error(다시 시도)', async () => {
    for (const invoke of [
      async () => ({ error: { message: 'FunctionsHttpError' } }),
      async () => {
        throw new Error('offline');
      },
    ]) {
      const { d, order } = deps({ invoke });
      await expect(requestAccountDeletion(d)).resolves.toEqual({ status: 'error' });
      expect(order).not.toContain('cleanup');
    }
  });

  it('SOC-R7: 계정은 지워졌는데 정리가 실패해도 deleted(오류만 알린다)', async () => {
    const { d, order } = deps({
      cleanup: async () => {
        throw new Error('disk');
      },
    });
    await expect(requestAccountDeletion(d)).resolves.toEqual({ status: 'deleted' });
    expect(order).toEqual(['invoke:{}', 'report']);
  });
});

describe('readAppleAuthorizationCode', () => {
  it('SOC-R7: authorizationCode가 있으면 ok, 없으면 error', async () => {
    await expect(readAppleAuthorizationCode(async () => ({ authorizationCode: 'c1' }))).resolves.toEqual({
      status: 'ok',
      code: 'c1',
    });
    await expect(readAppleAuthorizationCode(async () => ({ authorizationCode: null }))).resolves.toEqual({
      status: 'error',
    });
  });

  it('SOC-R7: 사용자가 취소하면 cancelled, 그 밖의 예외는 error', async () => {
    await expect(
      readAppleAuthorizationCode(async () => {
        throw Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' });
      }),
    ).resolves.toEqual({ status: 'cancelled' });
    await expect(
      readAppleAuthorizationCode(async () => {
        throw new Error('boom');
      }),
    ).resolves.toEqual({ status: 'error' });
  });
});
