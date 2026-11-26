import type { SupabaseClient } from '@supabase/supabase-js';

import { PUSH_TOKEN_STORAGE_KEY, createPushTokenStore, deletePushToken, registerPushToken } from './token-store';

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

const T = 'ExponentPushToken[abc]';

describe('push token store', () => {
  it('AUTH-R7: (사용자, 토큰)을 저장하고 읽는다. 없거나 깨졌으면 null', async () => {
    const mem = memoryStore();
    const store = createPushTokenStore(mem);
    await expect(store.read()).resolves.toBeNull();
    await store.save({ userId: 'u1', token: T });
    expect(mem.data.get(PUSH_TOKEN_STORAGE_KEY)).toBe(JSON.stringify({ userId: 'u1', token: T }));
    await expect(store.read()).resolves.toEqual({ userId: 'u1', token: T });
    await expect(createPushTokenStore(memoryStore({ [PUSH_TOKEN_STORAGE_KEY]: '{oops' })).read()).resolves.toBeNull();
    await expect(
      createPushTokenStore(memoryStore({ [PUSH_TOKEN_STORAGE_KEY]: '{"token":1}' })).read(),
    ).resolves.toBeNull();
  });

  it('AUTH-R9: clear는 저장값을 지운다', async () => {
    const mem = memoryStore({ [PUSH_TOKEN_STORAGE_KEY]: JSON.stringify({ userId: 'u1', token: T }) });
    await createPushTokenStore(mem).clear();
    expect(mem.data.has(PUSH_TOKEN_STORAGE_KEY)).toBe(false);
  });
});

describe('push token server', () => {
  it('AUTH-R7: register_push_token에 토큰·플랫폼, 이전 토큰이 있을 때만 p_previous_token', async () => {
    const rpc = jest.fn(async (_n: string, _a: unknown) => ({ error: null as unknown }));
    const client = { rpc } as unknown as SupabaseClient;
    await registerPushToken(client, { token: T, platform: 'ios', previous: null });
    await registerPushToken(client, { token: T, platform: 'android', previous: 'ExponentPushToken[old]' });
    expect(rpc.mock.calls).toEqual([
      ['register_push_token', { p_token: T, p_platform: 'ios' }],
      ['register_push_token', { p_token: T, p_platform: 'android', p_previous_token: 'ExponentPushToken[old]' }],
    ]);
    rpc.mockResolvedValueOnce({ error: { message: 'invalid_push_token' } });
    await expect(registerPushToken(client, { token: T, platform: 'ios', previous: null })).rejects.toEqual({
      message: 'invalid_push_token',
    });
  });

  it('AUTH-R9: 로그아웃 때 push_tokens에서 그 토큰 행을 지운다', async () => {
    const calls: unknown[] = [];
    let result: { error: unknown } = { error: null };
    const client = {
      from: (t: string) => {
        calls.push(['from', t]);
        return {
          delete: () => {
            calls.push(['delete']);
            return {
              eq: async (c: string, v: string) => {
                calls.push(['eq', c, v]);
                return result;
              },
            };
          },
        };
      },
    } as unknown as SupabaseClient;
    await deletePushToken(client, T);
    expect(calls).toEqual([['from', 'push_tokens'], ['delete'], ['eq', 'token', T]]);
    result = { error: { message: 'boom' } };
    await expect(deletePushToken(client, T)).rejects.toEqual({ message: 'boom' });
  });
});
