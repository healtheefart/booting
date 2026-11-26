import * as SecureStore from 'expo-secure-store';

import { getSupabase } from '@/src/lib/supabase';

import { createForgetQueue, createTokenCleanup } from './forget-queue';
import { createPushTokenStore, deletePushToken, forgetPushToken, type StoredPushToken } from './token-store';

// 이 기기에 저장한 푸시 토큰(보안 저장소). 등록(use-push-registration)과 로그아웃(AUTH-R9)이 같이 쓴다.
export const pushTokenStore = createPushTokenStore(SecureStore);

/** 로그아웃 때 지우지 못한 토큰의 '지울 목록'(#103). 남기기·flush·등록을 한 줄로 세운다 */
export const pushTokenCleanup = createTokenCleanup({
  queue: createForgetQueue(SecureStore),
  forget: (e) => forgetPushToken(getSupabase(), e),
});

/** 이 기기 (사용자, 토큰)(없으면 null) */
export const readDevicePushToken = (): Promise<StoredPushToken | null> => pushTokenStore.read();

export const clearDevicePushToken = (): Promise<void> => pushTokenStore.clear();

/** 서버에서 이 기기 토큰 행을 지운다(본인 세션이 있을 때, signOut 전에) */
export const deleteDevicePushToken = (token: string): Promise<void> => deletePushToken(getSupabase(), token);

/** 토큰 삭제가 실패했을 때 지울 목록에 남긴다(다음에 앱을 열 때 다시 지움) */
export const rememberDevicePushToken = (e: StoredPushToken): Promise<void> => pushTokenCleanup.remember(e);
