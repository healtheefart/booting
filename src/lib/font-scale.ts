// 큰 글씨 모드(SOC-R8, AUTH-R6). 앱 배율은 1 또는 1.3, 기기(OS) 글씨 배율과 곱한 최종 크기는 기본의 2.0배를 넘지 않는다.
export const LARGE_TEXT_SCALE = 1.3;
export const MAX_TOTAL_SCALE = 2.0;

export function baseScale(largeText: boolean): 1 | typeof LARGE_TEXT_SCALE {
  return largeText ? LARGE_TEXT_SCALE : 1;
}

/** 앱 배율(scale)을 직접 받는 형태. 배율은 컨텍스트에서 숫자로 오므로 AppText와 입력창이 이것을 쓴다. */
export function scaledTextStyle(size: number, scale: number): { fontSize: number; maxFontSizeMultiplier: number } {
  return { fontSize: size * scale, maxFontSizeMultiplier: MAX_TOTAL_SCALE / scale };
}

/** `maxFontSizeMultiplier`는 OS 배율에 곱해지므로 `2.0 / 앱 배율`로 둔다. */
export function textStyle(size: number, largeText: boolean): { fontSize: number; maxFontSizeMultiplier: number } {
  return scaledTextStyle(size, baseScale(largeText));
}
