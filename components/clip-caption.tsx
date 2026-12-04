import { StyleSheet, Text, View } from 'react-native';

import type { CaptionParts } from '@/src/features/reel/caption';
import { cameraColors } from '@/src/lib/theme';

// 글자판(REEL-R4, REC-R4·R18): 가운데 큰 촬영 시각, 그 바로 아래 메모, 맨 아래 입력값 한 줄, (있으면) 맨 위 글.
// 미리보기·하루 영상·합칠 때 새김(1280×720)이 이 부품 하나를 쓴다. 크기·여백은 모두 칸 높이의 비율이라
// 어느 크기로 그려도 같은 모양이다. 위치는 부르는 쪽이 잡고, 낭독기 레이블도 부르는 쪽이 준다.

/** 높이에 곱하는 비율 */
const RATIO = {
  edge: 0.04,
  time: 0.16,
  memo: 0.07,
  values: 0.06,
  top: 0.06,
  gap: 0.02,
  padX: 0.02,
  padY: 0.006,
  radius: 0.015,
  lineHeight: 1.2,
};
/** 긴 메모·입력값을 줄일 수 있는 최소 배율 */
const MIN_FONT_SCALE = 0.6;

export function ClipCaption({ parts, width, height }: { parts: CaptionParts; width: number; height: number }) {
  if (width <= 0 || height <= 0) return null;
  const edge = height * RATIO.edge;
  const timeSize = height * RATIO.time;
  // 메모는 가운데 시각 글줄(바탕 포함)의 아래 끝에서 조금 띄워 시작한다.
  const memoTop = height / 2 + (timeSize * RATIO.lineHeight) / 2 + height * (RATIO.padY + RATIO.gap);
  const line = {
    paddingHorizontal: height * RATIO.padX,
    paddingVertical: height * RATIO.padY,
    borderRadius: height * RATIO.radius,
    backgroundColor: cameraColors.scrim,
  };
  const font = (ratio: number, bold: boolean) => ({
    fontSize: height * ratio,
    lineHeight: height * ratio * RATIO.lineHeight,
    fontWeight: bold ? ('700' as const) : ('600' as const),
    color: cameraColors.onCamera,
    textAlign: 'center' as const,
  });
  const row = { position: 'absolute' as const, left: edge, right: edge, alignItems: 'center' as const };

  // 앱 화면과 mp4 새김의 모양이 같아야 하므로 글자 크기는 칸 비율로 고정하고 OS 글자 크기를 따르지 않는다.
  return (
    <View
      style={[styles.root, { width, height }]}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {parts.topText !== null ? (
        <View style={[row, { top: edge }]}>
          <View style={line}>
            <Text allowFontScaling={false} numberOfLines={2} style={font(RATIO.top, false)}>
              {parts.topText}
            </Text>
          </View>
        </View>
      ) : null}
      <View style={styles.center}>
        <View style={line}>
          <Text allowFontScaling={false} numberOfLines={1} style={font(RATIO.time, true)}>
            {parts.time}
          </Text>
        </View>
      </View>
      {parts.memo !== null ? (
        <View style={[row, { top: memoTop }]}>
          <View style={line}>
            <Text
              allowFontScaling={false}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={MIN_FONT_SCALE}
              style={font(RATIO.memo, true)}
            >
              {parts.memo}
            </Text>
          </View>
        </View>
      ) : null}
      {parts.valuesLine !== null ? (
        <View style={[row, { bottom: edge }]}>
          <View style={line}>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              ellipsizeMode="tail"
              adjustsFontSizeToFit
              minimumFontScale={MIN_FONT_SCALE}
              style={font(RATIO.values, false)}
            >
              {parts.valuesLine}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden' },
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
