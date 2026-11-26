import type { ExpoConfig } from 'expo/config';
import appConfig from '../../../../app.config';

// 하루 영상 저장은 쓰기 전용이다. 저장용 expo-media-library 설정 플러그인이 기본으로 넣는
// 사진·영상 읽기 권한이 Android 매니페스트에 들어가지 않게 막혀 있는지 지킨다(core-beliefs 3, M4 보안 검토).
// 최종 설정(app.config.ts)을 읽는다.
const expo: ExpoConfig = (appConfig as (ctx: unknown) => ExpoConfig)({ config: {} });

describe('app.config.ts 저장 권한', () => {
  it('REEL-R6: Android는 사진·영상 읽기 권한을 매니페스트에서 뺀다', () => {
    const blocked = expo.android?.blockedPermissions ?? [];
    expect(blocked).toEqual(
      expect.arrayContaining([
        'android.permission.READ_MEDIA_VIDEO',
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_MEDIA_AUDIO',
        'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      ]),
    );
    expect(expo.android?.permissions ?? []).not.toContain('android.permission.READ_MEDIA_VIDEO');

    const plugin = expo.plugins?.find(
      (p): p is [string, Record<string, unknown>] => Array.isArray(p) && p[0] === 'expo-media-library',
    );
    expect(plugin?.[1].granularPermissions).toEqual([]);
    expect(plugin?.[1]).not.toHaveProperty('photosPermission');
  });
});
