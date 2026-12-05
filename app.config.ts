import type { ExpoConfig } from 'expo/config';

import { withAndroidFontScale } from './src/lib/android-font-scale.ts';
import { parseWebOrigin } from './src/lib/web-origin.ts';

// 앱 설정 전체. app.json에서 옮겼다(M5 Task 9). 초대 도메인(EXPO_PUBLIC_WEB_ORIGIN)과 카카오 키는 환경 변수로 받고,
// 없으면 해당 설정을 통째로 뺀다(`applinks:undefined` 방지, 로컬 빌드가 깨지지 않게).
type Env = Record<string, string | undefined>;

export function buildExpoConfig(env: Env): ExpoConfig {
  const host = parseWebOrigin(env.EXPO_PUBLIC_WEB_ORIGIN)?.host ?? null;
  const kakaoKey = env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;

  // #248: 글꼴 크기를 바꿔도 Android가 화면을 다시 만들지 않게 한다(보던 화면 유지).
  // ExpoConfig.plugins 타입은 함수 플러그인을 받지 않아 결과 설정에 바로 적용한다.
  return withAndroidFontScale({
    name: '부팅',
    slug: 'booting',
    // Expo 프로젝트(공개 값). projectId가 없으면 푸시 토큰 등록을 건너뛴다(src/lib/push/register.ts, #158)
    owner: 'healtheefart',
    extra: {
      eas: { projectId: '78bbc259-66d0-4e00-b7f4-df788063d2c5' },
    },
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'app.booting',
      usesAppleSignIn: true,
      infoPlist: {
        NSCameraUsageDescription:
          '기록 영상을 찍으려면 카메라를 쓸 수 있어야 해요. 앱에서 직접 찍은 영상만 올릴 수 있어요.',
        NSMicrophoneUsageDescription: '영상에 소리를 담으려면 마이크를 쓸 수 있어야 해요.',
      },
      ...(host ? { associatedDomains: [`applinks:${host}`] } : {}),
    },
    android: {
      adaptiveIcon: {
        backgroundColor: '#E6F4FE',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
      package: 'app.booting',
      permissions: ['android.permission.CAMERA', 'android.permission.RECORD_AUDIO'],
      blockedPermissions: [
        'android.permission.READ_MEDIA_VIDEO',
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_MEDIA_AUDIO',
        'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      ],
      ...(host
        ? {
            intentFilters: [
              {
                action: 'VIEW',
                autoVerify: true,
                data: [{ scheme: 'https', host, pathPrefix: '/invite' }],
                category: ['BROWSABLE', 'DEFAULT'],
              },
            ],
          }
        : {}),
    },
    web: {
      favicon: './assets/favicon.png',
    },
    scheme: 'booting',
    plugins: [
      'expo-router',
      'expo-secure-store',
      'expo-web-browser',
      'expo-apple-authentication',
      ['expo-image-picker', { photosPermission: '프로필 사진과 채팅 사진을 고르려면 사진 접근을 허용해 주세요.' }],
      'expo-video',
      // REC-R21: 앱은 세로로 시작하고, 촬영 화면만 JS(lockAsync)로 가로로 잠근다.
      ['expo-screen-orientation', { initialOrientation: 'PORTRAIT_UP' }],
      ['expo-font', { android: { fonts: ['./assets/fonts/NotoColorEmoji.ttf'] } }],
      '@sentry/react-native',
      ['expo-notifications', { defaultChannel: 'default' }],
      'expo-sharing',
      [
        'expo-media-library',
        {
          savePhotosPermission: '하루 영상을 사진 앱에 저장하려면 사진을 추가할 수 있어야 해요.',
          granularPermissions: [],
        },
      ],
      // #186: 카카오 SDK(com.kakao.sdk:v2-*)는 카카오 Maven 저장소에만 있다. 카카오 패키지는 키 유무와
      // 상관없이 autolinking되므로 저장소는 항상 넣는다.
      [
        'expo-build-properties',
        { android: { extraMavenRepos: ['https://devrepo.kakao.com/nexus/content/groups/public/'] } },
      ],
      ...(kakaoKey
        ? [
            [
              '@react-native-kakao/core',
              { nativeAppKey: kakaoKey, android: { forwardKakaoLinkIntentFilterToMainActivity: true }, ios: {} },
            ] as [string, Record<string, unknown>],
          ]
        : []),
    ],
    experiments: {
      typedRoutes: true,
    },
  });
}

export default (): ExpoConfig => buildExpoConfig(process.env);
