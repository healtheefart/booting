import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import {
  CAMERA_ORIENTATION_SOURCE,
  cameraLiveClock,
  lockCameraLandscape,
  msUntilNextMinute,
  restorePortrait,
  CAMERA_LOCKS,
} from './camera-orientation';
import { OrientationLock } from 'expo-screen-orientation';

// 화면(camera.tsx)이 실제로 넘기는 잠금 값을 그대로 쓴다.
const locks = CAMERA_LOCKS;
const { LANDSCAPE_LEFT, LANDSCAPE_RIGHT } = OrientationLock;

const api = (impl?: () => Promise<void>) => ({ lockAsync: jest.fn(impl ?? (() => Promise.resolve())) });

describe('가로 촬영 화면(REC-R21)', () => {
  it('REC-R21: 지금 시각은 KST 24시간제 HH:mm', () => {
    expect(cameraLiveClock(new Date('2026-12-02T23:12:00Z'))).toBe('08:12');
    expect(cameraLiveClock(new Date('2026-12-02T15:05:00Z'))).toBe('00:05');
    expect(cameraLiveClock(new Date('2026-12-02T09:59:59Z'))).toBe('18:59');
    expect(cameraLiveClock(new Date('2026-12-02T14:59:30Z'))).toBe('23:59');
  });

  it('REC-R21: 왼쪽·오른쪽 가로 모두 저장 영상이 똑바른 가로가 되는 회전값', async () => {
    const a = api();
    await lockCameraLandscape(a, locks);
    // 한쪽 가로로 고정하지 않고 양쪽 가로로 잠가, 어느 쪽으로 돌려도 화면이 따라 돈다.
    expect(a.lockAsync).toHaveBeenCalledTimes(1);
    expect(a.lockAsync).toHaveBeenCalledWith(locks.landscape);
    expect(a.lockAsync).not.toHaveBeenCalledWith(LANDSCAPE_LEFT);
    expect(a.lockAsync).not.toHaveBeenCalledWith(LANDSCAPE_RIGHT);
    // 영상 출력 방향은 화면(interface)을 따른다: 가로로 잠긴 화면이 곧 똑바른 가로 영상이다.
    expect(CAMERA_ORIENTATION_SOURCE).toBe('interface');
  });

  it('REC-R21: 촬영 화면 잠금 값은 expo-screen-orientation의 양쪽 가로와 세로 위', () => {
    expect(CAMERA_LOCKS).toEqual({ landscape: OrientationLock.LANDSCAPE, portraitUp: OrientationLock.PORTRAIT_UP });
  });

  it('REC-R21: 촬영 화면을 닫거나 녹화가 끝나면 세로로 돌아감', async () => {
    const a = api();
    await restorePortrait(a, locks);
    expect(a.lockAsync).toHaveBeenCalledTimes(1);
    expect(a.lockAsync).toHaveBeenCalledWith(locks.portraitUp);
  });

  it('REC-R21: 방향 잠금이 실패해도 촬영 화면은 멈추지 않음', async () => {
    const failing = api(() => Promise.reject(new Error('iPad multitasking')));
    await expect(lockCameraLandscape(failing, locks)).resolves.toBeUndefined();
    await expect(restorePortrait(failing, locks)).resolves.toBeUndefined();
    // 동기로 던지는 구현도 삼킨다
    const throwing = {
      lockAsync: jest.fn(() => {
        throw new Error('sync');
      }),
    };
    await expect(lockCameraLandscape(throwing, locks)).resolves.toBeUndefined();
    await expect(restorePortrait(throwing, locks)).resolves.toBeUndefined();
  });

  it('REC-R21: 시각은 1분마다 다음 분 경계에 맞춰 바뀜(폴링 없음)', () => {
    expect(msUntilNextMinute(new Date('2026-12-02T23:12:00.000Z'))).toBe(60000);
    expect(msUntilNextMinute(new Date('2026-12-02T23:12:59.999Z'))).toBe(1);
    expect(msUntilNextMinute(new Date('2026-12-02T23:12:30.250Z'))).toBe(29750);
    // 값은 언제나 1~60000ms(바로 다시 울리는 0이나 1분 넘게 늦는 값이 없음)
    for (let ms = 0; ms < 60000; ms += 997) {
      const v = msUntilNextMinute(new Date(Date.UTC(2026, 11, 2, 23, 12, 0, 0) + ms));
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(60000);
    }
  });
});

describe('화면 시계와 촬영 시각(REC-R21 보안 확인)', () => {
  it('REC-R21: 화면 시계 값은 촬영 시각(capturedAt)에 쓰지 않음', () => {
    const root = join(__dirname, '../../..');
    // 시계 문자열은 촬영 화면(camera.tsx)에서 그리기에만 쓴다. 기록 저장 경로와 촬영 모달은 시계를 모른다.
    const dirs = ['src/features/records', 'app/(modals)/record'];
    const users: string[] = [];
    for (const dir of dirs) {
      for (const name of readdirSync(join(root, dir))) {
        if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        const src = readFileSync(join(root, dir, name), 'utf8');
        if (src.includes('cameraLiveClock')) users.push(`${dir}/${name}`);
      }
    }
    expect(users.sort()).toEqual(['src/features/records/camera-orientation.ts', 'src/features/records/camera.tsx']);
    // 촬영 모달은 클립을 받은 순간의 Date를 촬영 시각으로 넣는다(분 단위 문자열이 아님).
    const modal = readFileSync(join(root, 'app/(modals)/record/[challengeId].tsx'), 'utf8');
    expect(modal).toMatch(/capturedAt: new Date\(\)/);
  });
});
