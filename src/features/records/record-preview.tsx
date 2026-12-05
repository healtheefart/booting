import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { ClipCaption } from '@/components/clip-caption';
import { AppText } from '@/components/ui';
import { fitRect, type CaptionParts } from '@/src/features/reel';
import { cameraColors, lightColors, radius, space, touch } from '@/src/lib/theme';
import { recordStrings } from './strings';

// 한 화면 미리보기의 영상 칸(REC-R4·R18): 클립을 소리 없이 반복 재생하고, 누르면 메모 창을 연다.
// 영상 위에는 하루 영상·새김과 같은 글자판(시각·메모·입력값, REEL-R4)을 영상이 놓인 사각형에 맞춰 겹친다.
// 촬영 원본 파일에는 글자를 넣지 않는다(새김은 합칠 때만).
// 저장 중(`saving`)에는 누름 영역을 막아 메모 창이 열리지 않게 한다.
export function RecordPreview({
  uri,
  memo,
  caption,
  onPress,
  saving = false,
}: {
  uri: string;
  /** 접근성 레이블에 함께 읽는 메모 */
  memo: string | null;
  /** 영상 위 글자판 */
  caption: CaptionParts;
  onPress: () => void;
  saving?: boolean;
}) {
  const s = recordStrings.preview;
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const rect = fitRect(size.width, size.height);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ width, height });
  };
  return (
    <View style={styles.wrap}>
      <View style={styles.video} onLayout={onLayout}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          nativeControls={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        />
        {/* 영상 위 전체를 덮는 누름 영역. 영상 뷰가 터치를 가져가지 않게 형제로 둔다. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={memo !== null ? s.videoLabelWithMemo(memo) : s.videoLabel}
          accessibilityHint={s.videoHint}
          accessibilityState={{ disabled: saving }}
          disabled={saving}
          onPress={onPress}
          style={styles.tap}
        >
          <View
            style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
            pointerEvents="none"
          >
            <ClipCaption parts={caption} width={rect.width} height={rect.height} />
          </View>
        </Pressable>
      </View>
      <AppText variant="caption" color={lightColors.textMuted}>
        {s.memoTip}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  // 가로 클립(1280×720)이 꽉 차게 16:9 칸에 담는다. 세로 화면에서 위쪽에 놓여 아래 입력 폼이 함께 보인다(REC-R4).
  video: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: cameraColors.stage,
  },
  tap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, minHeight: touch.min },
});
