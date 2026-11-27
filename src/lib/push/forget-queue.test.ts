import { FORGET_TOKENS_STORAGE_KEY, createForgetQueue, createTokenCleanup } from './forget-queue';

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItemAsync: async (k: string) => data.get(k) ?? null,
    setItemAsync: async (k: string, v: string) => {
      data.set(k, v);
    },
    deleteItemAsync: async (k: string) => {
      data.delete(k);
    },
  };
}

const t = (n: number) => `ExponentPushToken[t${n}]`;

describe('지울 목록(#103)', () => {
  it('AUTH-R9: 지울 목록은 같은 토큰을 한 번만, 최대 10개', async () => {
    const mem = memoryStore();
    const q = createForgetQueue(mem);
    await expect(q.read()).resolves.toEqual([]);
    await q.add({ userId: 'a', token: t(1) });
    await q.add({ userId: 'b', token: t(1) });
    expect(await q.read()).toEqual([{ userId: 'b', token: t(1) }]);
    for (let i = 2; i <= 12; i++) await q.add({ userId: 'a', token: t(i) });
    const list = await q.read();
    expect(list).toHaveLength(10);
    // 오래된 것부터 밀려난다
    expect(list[0]).toEqual({ userId: 'a', token: t(3) });
    expect(list[9]).toEqual({ userId: 'a', token: t(12) });
    await q.remove(t(5));
    expect((await q.read()).map((e) => e.token)).not.toContain(t(5));
    // 모두 빠지면 저장 키를 지운다
    for (const e of await q.read()) await q.remove(e.token);
    expect(mem.data.has(FORGET_TOKENS_STORAGE_KEY)).toBe(false);
  });

  it('AUTH-R9: 지울 목록 저장값이 깨졌으면 빈 목록', async () => {
    await expect(createForgetQueue(memoryStore({ [FORGET_TOKENS_STORAGE_KEY]: '{oops' })).read()).resolves.toEqual([]);
    await expect(
      createForgetQueue(memoryStore({ [FORGET_TOKENS_STORAGE_KEY]: '[{"token":1}]' })).read(),
    ).resolves.toEqual([]);
  });

  it('AUTH-R9: flush는 성공한 것만 빼고 실패하면 멈춰 남겨 둠', async () => {
    const q = createForgetQueue(memoryStore());
    await q.add({ userId: 'a', token: t(1) });
    await q.add({ userId: 'a', token: t(2) });
    await q.add({ userId: 'a', token: t(3) });
    const forget = jest.fn(async (e: { token: string }) => {
      if (e.token === t(2)) throw new TypeError('Network request failed');
    });
    const c = createTokenCleanup({ queue: q, forget });
    await c.flush();
    expect(forget.mock.calls.map(([e]) => e.token)).toEqual([t(1), t(2)]);
    expect((await q.read()).map((e) => e.token)).toEqual([t(2), t(3)]);

    forget.mockImplementation(async () => {});
    await c.flush();
    await expect(q.read()).resolves.toEqual([]);
    // 비어 있으면 서버를 부르지 않는다
    forget.mockClear();
    await c.flush();
    expect(forget).not.toHaveBeenCalled();
  });

  it('AUTH-R9: 등록 직전에 그 토큰을 지울 목록에서 빼고 flush와 겹치지 않음', async () => {
    const q = createForgetQueue(memoryStore());
    await q.add({ userId: 'a', token: t(1) });
    const calls: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const forget = jest.fn(async (e: { token: string }) => {
      calls.push(`forget:start:${e.token}`);
      await gate;
      calls.push(`forget:end:${e.token}`);
    });
    const c = createTokenCleanup({ queue: q, forget });
    const flushing = c.flush();
    const registering = c.beforeRegister(t(1), async () => {
      calls.push(`register:${t(1)}`);
    });
    await new Promise((r) => setImmediate(r));
    // flush가 끝나기 전에는 등록하지 않는다
    expect(calls).toEqual([`forget:start:${t(1)}`]);
    release();
    await Promise.all([flushing, registering]);
    expect(calls).toEqual([`forget:start:${t(1)}`, `forget:end:${t(1)}`, `register:${t(1)}`]);

    // 같은 사용자가 다시 로그인: 등록 직전에 목록에서 빠지므로 뒤이은 flush가 새 등록을 지우지 않는다
    await q.add({ userId: 'a', token: t(1) });
    forget.mockClear();
    await c.beforeRegister(t(1), async () => {});
    await c.flush();
    expect(forget).not.toHaveBeenCalled();
  });

  it('AUTH-R9: 등록이 실패해도 다음 flush·등록은 계속 진행', async () => {
    const q = createForgetQueue(memoryStore());
    const c = createTokenCleanup({ queue: q, forget: async () => {} });
    await expect(
      c.beforeRegister(t(1), async () => {
        throw new Error('net');
      }),
    ).rejects.toThrow('net');
    await c.remember({ userId: 'a', token: t(2) });
    expect((await q.read()).map((e) => e.token)).toEqual([t(2)]);
    await c.flush();
    await expect(q.read()).resolves.toEqual([]);
  });
});
