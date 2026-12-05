// 가로 촬영 화면(REC-R21)의 순수 로직: 지금 시각 표시, 다음 분 경계까지 남은 시간, 화면 방향 잠금.
// 네이티브 모듈(expo-screen-orientation)은 직접 부르지 않고 주입받는다(camera.tsx가 넘긴다).

import { OrientationLock } from 'expo-screen-orientation';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * 영상 출력 방향의 기준. 화면(interface)이 가로로 잠겨 있으므로 왼쪽·오른쪽 어느 쪽으로 돌려도 똑바른 가로로 저장되고,
 * 세로로 들고 찍으면 장면이 누운 채로 저장된다(REC-R21). 기본값 'device'는 세로로 들면 세로 영상이 되어 쓰지 않는다.
 */
export const CAMERA_ORIENTATION_SOURCE = 'interface' as const;

/** 촬영 화면 가운데 큰 시각: KST 24시간제 `HH:mm` */
export function cameraLiveClock(now: Date): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(11, 16);
}

/** 다음 분 경계까지 남은 ms(1~60000). 시계는 이 값으로 타이머 하나를 걸고, 울리면 다시 계산한다(폴링 없음). */
export function msUntilNextMinute(now: Date): number {
  return MINUTE_MS - (now.getTime() % MINUTE_MS);
}

export type OrientationApi = { lockAsync: (lock: number) => Promise<void> };
/** expo-screen-orientation의 OrientationLock 값: 양쪽 가로(LANDSCAPE)와 세로 위(PORTRAIT_UP) */
export type Locks = { landscape: number; portraitUp: number };
/** 촬영 화면이 쓰는 잠금 값: 양쪽 가로(한쪽으로 고정하지 않음)와 세로 위 */
export const CAMERA_LOCKS: Locks = { landscape: OrientationLock.LANDSCAPE, portraitUp: OrientationLock.PORTRAIT_UP };

// 잠금이 거절돼도(예: iPad 멀티태스킹) 촬영은 계속돼야 하므로 실패를 삼킨다.
async function lockQuietly(api: OrientationApi, lock: number): Promise<void> {
  try {
    await api.lockAsync(lock);
  } catch {
    // 방향 잠금 실패는 촬영을 막지 않는다.
  }
}

/** 촬영 화면을 양쪽 가로로 잠근다(한쪽 가로로 고정하지 않는다). */
export function lockCameraLandscape(api: OrientationApi, locks: Locks): Promise<void> {
  return lockQuietly(api, locks.landscape);
}

/** 촬영 화면을 닫거나 녹화가 끝나면 세로로 돌린다. */
export function restorePortrait(api: OrientationApi, locks: Locks): Promise<void> {
  return lockQuietly(api, locks.portraitUp);
}
