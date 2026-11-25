import * as AppleAuthentication from 'expo-apple-authentication';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { getSupabase } from '@/src/lib/supabase';
import { performLogout, type LogoutDeps } from './logout';
import { submitOnboarding, type OnboardingInput, type PreparedAvatar } from './onboarding';
import { createOAuthFlow, signInWithApple, type OAuthProvider } from './sign-in';

// 기기 기능(브라우저, Apple, 사진)과 Supabase를 순수 로직에 이어 주는 얇은 연결부.
// 판단은 sign-in.ts · onboarding.ts · logout.ts(테스트됨)에 있다.

WebBrowser.maybeCompleteAuthSession();

let flow: ReturnType<typeof createOAuthFlow> | null = null;
function getFlow() {
  flow ??= createOAuthFlow({
    auth: getSupabase().auth,
    openAuthSession: (url, redirectUrl) => WebBrowser.openAuthSessionAsync(url, redirectUrl),
  });
  return flow;
}

export const signInWithProvider = (provider: OAuthProvider) => getFlow().signIn(provider);

/** 딥링크(콜백 화면, 콜드 스타트 포함)로 들어온 URL 처리. 같은 code는 한 번만 교환된다. */
export const handleAuthCallbackUrl = (url: string) => getFlow().handleCallbackUrl(url);

export const isAppleSignInAvailable = Platform.OS === 'ios';

export function signInWithAppleNative() {
  return signInWithApple({
    auth: getSupabase().auth,
    getCredential: async () => {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME],
      });
      const { givenName, familyName } = credential.fullName ?? {};
      const fullName = [familyName, givenName].filter(Boolean).join('');
      return { identityToken: credential.identityToken, fullName: fullName || null };
    },
  });
}

const AVATAR_SIZE = 512;

/** 사진을 기기에서 줄여 JPEG 바이트로 만든다(AUTH-R5). 원본은 기기 파일 또는 https 주소(소셜 사진). */
async function prepareAvatar(uri: string): Promise<PreparedAvatar> {
  const result = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: AVATAR_SIZE } }], {
    compress: 0.8,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  const body = await (await fetch(result.uri)).arrayBuffer();
  return { body, size: body.byteLength };
}

/** 앨범에서 아바타 사진을 고른다. 취소하면 null. */
export async function pickAvatarImage(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  return result.canceled ? null : (result.assets[0]?.uri ?? null);
}

export const saveOnboarding = (input: OnboardingInput) =>
  submitOnboarding({ client: getSupabase(), prepareAvatar }, input);

/** 로그아웃. 대기열·쿼리 캐시·스토어 정리는 부르는 쪽이 넘긴다. */
export const logout = (deps: Pick<LogoutDeps, 'clearQueue' | 'clearQueryCache' | 'resetStores'>) =>
  performLogout({
    ...deps,
    signOut: () => getSupabase().auth.signOut(),
    signOutLocal: () => getSupabase().auth.signOut({ scope: 'local' }),
  });
