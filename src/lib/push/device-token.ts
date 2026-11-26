import * as SecureStore from 'expo-secure-store';

import { getSupabase } from '@/src/lib/supabase';

import { createPushTokenStore, deletePushToken } from './token-store';

// 이 기기에 저장한 푸시 토큰(보안 저장소). 등록(use-push-registration)과 로그아웃(AUTH-R9)이 같이 쓴다.
export const pushTokenStore = createPushTokenStore(SecureStore);

/** 이 기기 토큰(없으면 null) */
export async function readDevicePushToken(): Promise<string | null> {
  return (await pushTokenStore.read())?.token ?? null;
}

export const clearDevicePushToken = (): Promise<void> => pushTokenStore.clear();

/** 서버에서 이 기기 토큰 행을 지운다(본인 세션이 있을 때, signOut 전에) */
export const deleteDevicePushToken = (token: string): Promise<void> => deletePushToken(getSupabase(), token);
