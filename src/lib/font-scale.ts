// 큰 글씨 모드(SOC-R8, AUTH-R6). 앱 배율은 1 또는 1.3, 기기(OS) 글씨 배율과 곱한 최종 크기는 기본의 2.0배를 넘지 않는다.
export const LARGE_TEXT_SCALE = 1.3;
export const MAX_TOTAL_SCALE = 2.0;
/** 최종 글씨 배율이 이 값 이상이면 좁은 자리의 안내를 짧게 보인다(#307, CHAT-R10 큰 글씨 예외). */
export const COMPACT_TEXT_SCALE = 1.5;

/** 화면에 그려지는 최종 글씨 배율: 앱 배율 × OS 배율, 상한 2.0(SOC-R8). */
export function totalTextScale(appScale: number, osScale: number): number {
  return Math.min(appScale * osScale, MAX_TOTAL_SCALE);
}

/** 큰 글씨라 짧은 안내(한 줄 알림 꺼짐 배너, 짧은 입력 안내)를 쓸지(#307). */
export function isCompactText(appScale: number, osScale: number): boolean {
  return totalTextScale(appScale, osScale) >= COMPACT_TEXT_SCALE;
}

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
