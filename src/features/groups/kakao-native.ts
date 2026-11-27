import { kakaoInviteTemplate } from './kakao-share';

// 카카오 SDK를 부르는 얇은 래퍼(GRP-R5). 네이티브 모듈은 부를 때만 불러와서, 키가 없거나
// 네이티브 빌드가 아닌 곳(테스트, 웹)에서 앱이 깨지지 않는다.
let initializedKey: string | null = null;

/** 카카오톡 공유 창을 연다. 카카오 키가 없으면 보내지 않고 false를 돌려준다(호출한 쪽에서 시스템 공유로 대신한다). */
export async function shareInviteViaKakao(groupName: string, url: string): Promise<boolean> {
  const key = process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;
  if (!key) return false;
  /* eslint-disable @typescript-eslint/no-require-imports */
  const core = require('@react-native-kakao/core') as typeof import('@react-native-kakao/core');
  const share = require('@react-native-kakao/share') as typeof import('@react-native-kakao/share');
  /* eslint-enable @typescript-eslint/no-require-imports */
  if (initializedKey !== key) {
    await core.initializeKakaoSDK(key);
    initializedKey = key;
  }
  await share.shareFeedTemplate({
    template: kakaoInviteTemplate(groupName, url),
    useWebBrowserIfKakaoTalkNotAvailable: true,
  });
  return true;
}
