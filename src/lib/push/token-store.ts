import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

// 이 기기 푸시 토큰 보관과 서버 반영(AUTH-R7, R9).
// 기기에는 마지막으로 등록한 (사용자, 토큰)을 보안 저장소에 둔다. 토큰은 로그·Sentry에 남기지 않는다(SECURITY).
// 사용자도 함께 두는 이유: 로그아웃 없이 다른 계정으로 바뀌면 같은 토큰이라도 새 사용자로 다시 등록해야 한다.

export const PUSH_TOKEN_STORAGE_KEY = 'booting.push-token';

export type StoredPushToken = { userId: string; token: string };

export type KeyValueStore = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

const storedSchema = z.object({ userId: z.string(), token: z.string() });

export function createPushTokenStore(store: KeyValueStore) {
  return {
    /** 저장된 값. 없거나 깨졌으면 null */
    async read(): Promise<StoredPushToken | null> {
      const raw = await store.getItemAsync(PUSH_TOKEN_STORAGE_KEY);
      if (raw === null) return null;
      try {
        const r = storedSchema.safeParse(JSON.parse(raw));
        return r.success ? r.data : null;
      } catch {
        // JSON이 깨졌으면 없는 것으로 보고 다시 등록하게 한다
        return null;
      }
    },
    save(v: StoredPushToken): Promise<void> {
      return store.setItemAsync(PUSH_TOKEN_STORAGE_KEY, JSON.stringify(v));
    },
    clear(): Promise<void> {
      return store.deleteItemAsync(PUSH_TOKEN_STORAGE_KEY);
    },
  };
}

export type PushTokenStore = ReturnType<typeof createPushTokenStore>;

/** 토큰 등록. 같은 기기의 이전 토큰(previous)은 서버가 본인 것일 때만 지운다. */
export async function registerPushToken(
  client: SupabaseClient,
  a: { token: string; platform: 'ios' | 'android'; previous: string | null },
): Promise<void> {
  const args: Record<string, string> = { p_token: a.token, p_platform: a.platform };
  if (a.previous) args.p_previous_token = a.previous;
  const { error } = await client.rpc('register_push_token', args);
  if (error) throw error;
}

/**
 * 로그아웃 때 지우지 못한 토큰 행을 로그인 없이 지운다(#103). 토큰과 소유자가 모두 맞는 행만 지워지고,
 * 지웠는지는 돌려받지 않는다(이미 없거나 소유자가 바뀌었어도 성공).
 */
export async function forgetPushToken(client: SupabaseClient, e: StoredPushToken): Promise<void> {
  const { error } = await client.rpc('forget_push_token', { p_token: e.token, p_user_id: e.userId });
  if (error) throw error;
}

/** 이 기기 토큰 행을 지운다(로그아웃, RLS로 본인 행만) */
export async function deletePushToken(client: SupabaseClient, token: string): Promise<void> {
  const { error } = await client.from('push_tokens').delete().eq('token', token);
  if (error) throw error;
}
