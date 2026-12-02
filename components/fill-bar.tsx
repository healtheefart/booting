import { StyleSheet, View } from 'react-native';

import { lightColors, radius, space } from '@/src/lib/theme';

/** 쌓인 양 막대(track 위 fill). 장식이라 화면 낭독기에서 숨기고, 옆의 진행률 문구가 읽힌다. 훅을 쓰지 않는다. */
export function FillBar({ ratio, testID }: { ratio: number; testID?: string }) {
  return (
    <View
      testID={testID}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={styles.track}
    >
      <View
        testID={testID ? `${testID}-value` : undefined}
        style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: space.sm, borderRadius: radius.pill, backgroundColor: lightColors.track, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: lightColors.fill },
});
