import { useEffect } from 'react';
import { AppState } from 'react-native';

import { pushTokenCleanup } from './device-token';

/**
 * 로그아웃 때 지우지 못한 푸시 토큰을 앱 시작과 앱이 앞으로 올 때 다시 지운다(AUTH-R9, #103).
 * 로그인 여부와 관계없이 돈다(로그아웃한 채로 앱을 다시 여는 경우). 목록이 비면 서버를 부르지 않는다. 폴링하지 않는다.
 */
export function useForgetPushTokens(): void {
  useEffect(() => {
    const run = () => {
      // 저장소 읽기 실패 등은 다음 기회에 다시 한다(토큰 값은 남기지 않는다)
      pushTokenCleanup.flush().catch(() => undefined);
    };
    run();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => sub.remove();
  }, []);
}
