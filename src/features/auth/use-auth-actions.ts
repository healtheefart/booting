import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { once } from '@/src/lib/once';
import {
  clearDevicePushToken,
  deleteDevicePushToken,
  readDevicePushToken,
  rememberDevicePushToken,
} from '@/src/lib/push';
import { getSupabase } from '@/src/lib/supabase';
import { appleDisplayName } from './apple-name';
import { createAvatarPicker, createAvatarPreparer } from './avatar-image';
import { readAppleAuthorizationCode, requestAccountDeletion } from './delete-account';
import { performLogout, type LogoutDeps } from './logout';
import { submitOnboarding, type OnboardingInput } from './onboarding';
import { submitProfileEdit, type ProfileEditInput } from './profile-edit';
import { createAppleNonce, createOAuthFlow, signInWithApple, type OAuthProvider } from './sign-in';

// 기기 기능(브라우저, Apple, 사진)과 Supabase를 순수 로직에 이어 주는 연결부.
// 판단은 sign-in.ts · onboarding.ts · logout.ts · avatar-image.ts · apple-name.ts에 있다.

WebBrowser.maybeCompleteAuthSession();

const getFlow = once(() =>
  createOAuthFlow({
    auth: getSupabase().auth,
    openAuthSession: (url, redirectUrl) => WebBrowser.openAuthSessionAsync(url, redirectUrl),
  }),
);

export const signInWithProvider = (provider: OAuthProvider) => getFlow().signIn(provider);

/** 딥링크(콜백 화면, 콜드 스타트 포함)로 들어온 URL 처리. 같은 code는 한 번만 교환된다. */
export const handleAuthCallbackUrl = (url: string) => getFlow().handleCallbackUrl(url);

export const isAppleSignInAvailable = Platform.OS === 'ios';

export function signInWithAppleNative() {
  return signInWithApple({
    auth: getSupabase().auth,
    createNonce: () =>
      createAppleNonce({
        randomUUID: () => Crypto.randomUUID(),
        sha256: (value) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value),
      }),
    getCredential: async (hashedNonce) => {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME],
        nonce: hashedNonce,
      });
      return { identityToken: credential.identityToken, fullName: appleDisplayName(credential.fullName) };
    },
  });
}

/** 사진을 기기에서 줄여 JPEG 바이트로 만든다(AUTH-R5). 원본은 기기 파일 또는 https 주소(소셜 사진). */
const prepareAvatar = createAvatarPreparer({
  resizeToJpeg: async (uri, width, quality) =>
    (
      await ImageManipulator.manipulateAsync(uri, [{ resize: { width } }], {
        compress: quality,
        format: ImageManipulator.SaveFormat.JPEG,
      })
    ).uri,
  readBytes: async (uri) => (await fetch(uri)).arrayBuffer(),
});

/** 앨범에서 아바타 사진을 고른다. 취소하면 null. */
export const pickAvatarImage = createAvatarPicker(() =>
  ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 }),
);

export const saveOnboarding = (input: OnboardingInput) =>
  submitOnboarding({ client: getSupabase(), prepareAvatar }, input);

/** 설정에서 닉네임·아바타 수정(AUTH-R5, #58). 사진은 새로 골랐을 때만 올린다. */
export const saveProfileEdit = (input: ProfileEditInput) =>
  submitProfileEdit({ client: getSupabase(), prepareAvatar }, input);

/**
 * 로그아웃. 대기열·쿼리 캐시·스토어 정리는 부르는 쪽이 넘긴다.
 * 이 기기 푸시 토큰은 signOut 전에 서버에서 지우고(AUTH-R9), 끝나면 기기 저장값도 지운다.
 * 토큰 삭제가 실패해도 로그아웃은 계속하고 오류는 부르는 쪽의 report로 넘긴다(토큰 값은 넘기지 않는다).
 * 그 토큰은 기기 '지울 목록'에 남겨 다음에 앱을 열 때 다시 지운다(#103).
 */
export const logout = (deps: Pick<LogoutDeps, 'clearQueue' | 'clearQueryCache' | 'resetStores' | 'report'>) =>
  performLogout({
    ...deps,
    signOut: () => getSupabase().auth.signOut(),
    signOutLocal: () => getSupabase().auth.signOut({ scope: 'local' }),
    deviceToken: readDevicePushToken,
    deleteToken: deleteDevicePushToken,
    rememberToken: rememberDevicePushToken,
    clearStoredToken: clearDevicePushToken,
  });

/**
 * 앱 안 계정 삭제(SOC-R7). Apple 로그인 사용자는 Apple 로그인을 한 번 더 해 authorizationCode를 받는다(토큰 철회용).
 * Apple 로그인을 할 수 없는 기기(Android)에서는 재로그인 없이 진행한다(서버가 철회만 건너뜀, ADR-0027).
 * 서버(delete-account)가 지우고 나면 로그아웃과 같은 정리(대기열·이 기기 푸시 토큰·세션·캐시·스토어)를 한다.
 * 계정이 이미 지워져 서버 signOut이 실패해도 로컬 세션은 지운다(performLogout).
 */
export const deleteMyAccount = (
  deps: { provider: string | null } & Pick<LogoutDeps, 'clearQueue' | 'clearQueryCache' | 'resetStores' | 'report'>,
) =>
  requestAccountDeletion({
    provider: deps.provider,
    appleSignInAvailable: isAppleSignInAvailable,
    appleAuthorizationCode: () =>
      readAppleAuthorizationCode(async () => {
        const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
        return { authorizationCode: credential.authorizationCode };
      }),
    invoke: async (body) => {
      const { error } = await getSupabase().functions.invoke('delete-account', { body });
      return { error };
    },
    cleanup: () => logout(deps),
    report: deps.report,
  });
