import type { ExpoConfig } from 'expo/config';
import type { AndroidConfig } from 'expo/config-plugins';
import { buildExpoConfig } from '../../app.config';
import { addConfigChanges, withAndroidFontScale } from './android-font-scale';

type Manifest = AndroidConfig.Manifest.AndroidManifest;

// prebuild가 MainActivity에 넣는 기본값(fontScale 없음)
const DEFAULT_CHANGES = 'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode';

function manifestWith(configChanges: string | undefined): Manifest {
  return {
    manifest: {
      $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
      application: [
        {
          $: { 'android:name': '.MainApplication' },
          activity: [
            {
              $: {
                'android:name': '.MainActivity',
                ...(configChanges === undefined ? {} : { 'android:configChanges': configChanges }),
              },
              'intent-filter': [
                {
                  action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
                  category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
                },
              ],
            },
          ],
        },
      ],
    },
  } as Manifest;
}

// 설정 플러그인이 등록한 AndroidManifest mod를 실제로 돌린다
async function runManifestMod(manifest: Manifest): Promise<string | undefined> {
  const config = withAndroidFontScale({ name: 'booting', slug: 'booting' } as ExpoConfig);
  const mod = (config as { mods?: { android?: { manifest?: (c: unknown) => Promise<{ modResults: Manifest }> } } }).mods
    ?.android?.manifest;
  expect(mod).toBeDefined();
  const out = await mod!({
    ...config,
    modResults: manifest,
    modRequest: { platform: 'android', modName: 'manifest', introspect: false },
  });
  return out.modResults.manifest.application?.[0]?.activity?.[0]?.$['android:configChanges'];
}

describe('#248 글꼴 크기를 바꿔도 Activity를 다시 만들지 않는다', () => {
  it('기본 configChanges에 fontScale을 더한다(기존 값은 그대로)', async () => {
    const changes = (await runManifestMod(manifestWith(DEFAULT_CHANGES)))?.split('|');
    expect(changes).toEqual([...DEFAULT_CHANGES.split('|'), 'fontScale']);
  });

  it('configChanges가 없으면 fontScale만 넣는다', async () => {
    expect(await runManifestMod(manifestWith(undefined))).toBe('fontScale');
  });

  it('이미 fontScale이 있으면 두 번 넣지 않는다', () => {
    expect(addConfigChanges('orientation|fontScale', ['fontScale'])).toBe('orientation|fontScale');
    expect(addConfigChanges(' orientation | screenSize ', ['fontScale'])).toBe('orientation|screenSize|fontScale');
  });

  it('앱 설정에 이 플러그인의 AndroidManifest mod가 걸려 있다', () => {
    const mods = (buildExpoConfig({}) as { mods?: { android?: { manifest?: unknown } } }).mods;
    expect(typeof mods?.android?.manifest).toBe('function');
  });
});
