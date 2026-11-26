// 큰 글씨 모드(SOC-R8, AUTH-R6). 앱 배율은 1 또는 1.3, 기기(OS) 글씨 배율과 곱한 최종 크기는 기본의 2.0배를 넘지 않는다.
export const LARGE_TEXT_SCALE = 1.3;
export const MAX_TOTAL_SCALE = 2.0;

export function baseScale(largeText: boolean): 1 | 1.3 {
  return largeText ? 1.3 : 1;
}

/** `maxFontSizeMultiplier`는 OS 배율에 곱해지므로 `2.0 / 앱 배율`로 둔다. */
export function textStyle(size: number, largeText: boolean): { fontSize: number; maxFontSizeMultiplier: number } {
  const base = baseScale(largeText);
  return { fontSize: size * base, maxFontSizeMultiplier: MAX_TOTAL_SCALE / base };
}
