import * as auth from './index';

// 기기 기능 모듈은 네이티브라 Jest에서는 가짜로 바꾼다(여기서는 공개 목록만 확인한다).
jest.mock('expo-apple-authentication', () => ({ AppleAuthenticationScope: { FULL_NAME: 0 } }));
jest.mock('expo-image-manipulator', () => ({ SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn() }));
jest.mock('@/src/lib/supabase', () => ({ getSupabase: jest.fn() }));

it('AUTH: index.ts가 공개하는 것', () => {
  expect(Object.keys(auth).sort()).toEqual(
    [
      'OAUTH_REDIRECT_URL',
      'OnboardingError',
      'authKeys',
      'authStrings',
      'createCodeExchanger',
      'deleteMyAccount',
      'handleAuthCallbackUrl',
      'isAppleSignInAvailable',
      'isOnboarded',
      'logout',
      'nicknameSchema',
      'parseAuthCallback',
      'pickAvatarImage',
      'refreshAfterProfileSave',
      'resolveRoute',
      'saveOnboarding',
      'saveProfileEdit',
      'shouldClearSession',
      'shouldResetOnUserChange',
      'signInWithAppleNative',
      'signInWithProvider',
      'socialDefaults',
      'textScale',
      'useProfileQuery',
      'useSession',
      'useSetLargeTextMutation',
      'validateOnboarding',
      'validateProfileEdit',
    ].sort(),
  );
});
