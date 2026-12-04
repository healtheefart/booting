import { AndroidConfig, withAndroidManifest, type ConfigPlugin } from 'expo/config-plugins';

// #248: Android는 글꼴 크기가 바뀌면 configChanges에 fontScale이 없는 Activity를 다시 만든다.
// 그러면 보던 화면과 쓰던 글이 사라지고 첫 화면으로 돌아간다. MainActivity가 글꼴 배율 변경을
// 직접 받게 해, React Native가 화면 크기 이벤트(fontScale 포함)로 다시 그리게 한다.
const FONT_SCALE_CHANGES = ['fontScale'];

export function addConfigChanges(current: string | undefined, extra: readonly string[]): string {
  const values = (current ?? '')
    .split('|')
    .map((v) => v.trim())
    .filter(Boolean);
  for (const v of extra) if (!values.includes(v)) values.push(v);
  return values.join('|');
}

export const withAndroidFontScale: ConfigPlugin = (config) =>
  withAndroidManifest(config, (c) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(c.modResults);
    activity.$['android:configChanges'] = addConfigChanges(activity.$['android:configChanges'], FONT_SCALE_CHANGES);
    return c;
  });
