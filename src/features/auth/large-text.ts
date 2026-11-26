// 큰 글씨 모드(AUTH-R6). 기기의 시스템 글씨 크기는 React Native Text가 따로 따르므로, 여기서는 앱 설정 배율만 정한다.
import { baseScale, LARGE_TEXT_SCALE } from '@/src/lib/font-scale';

export { LARGE_TEXT_SCALE };

export function textScale(largeText: boolean | null | undefined): number {
  return baseScale(!!largeText);
}
