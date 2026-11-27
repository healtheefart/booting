// Android 8.1 이하의 시스템 이모지 글꼴은 Emoji 6~11 일부를 못 그린다(7.0은 허용 목록 1,640개 중 265개, 8.1은 77개; ADR-0014).
// 그래서 그 버전에서만 앱에 포함한 Noto Color Emoji를 쓴다. 글꼴 파일은 `assets/fonts/`, app.config.ts의 expo-font 플러그인이 Android에만 넣는다.

/** `assets/fonts/NotoColorEmoji.ttf`의 파일 이름(확장자 제외). Android 네이티브 글꼴 이름이 된다 */
export const EMOJI_FONT_FAMILY = 'NotoColorEmoji';

/** 이 API 레벨 미만(Android 9 = 28 미만)에서만 포함한 글꼴을 쓴다 */
export const EMOJI_FONT_BELOW_API = 28;

/** 이모지에 줄 fontFamily. 시스템 글꼴을 쓰면 undefined */
export function emojiFontFamily(os: string, version: string | number): string | undefined {
  if (os !== 'android') return undefined;
  const api = typeof version === 'number' ? version : Number(version);
  return Number.isFinite(api) && api < EMOJI_FONT_BELOW_API ? EMOJI_FONT_FAMILY : undefined;
}
