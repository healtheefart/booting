import { useVideoPlayer, VideoView } from 'expo-video';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { cameraColors, lightColors, radius, space, touch } from '@/src/lib/theme';
import { recordStrings } from './strings';

// 한 화면 미리보기의 영상 칸(REC-R4·R18): 클립을 소리 없이 반복 재생하고, 누르면 메모 창을 연다.
// 쓴 메모는 영상 위쪽에 반투명 바탕 위 흰 글자로 겹쳐 보인다. 영상 파일에 새기지 않는다(ADR-0032).
// 저장 중(`saving`)에는 누름 영역을 막아 메모 창이 열리지 않게 한다.
export function RecordPreview({
  uri,
  memo,
  onPress,
  saving = false,
}: {
  uri: string;
  memo: string | null;
  onPress: () => void;
  saving?: boolean;
}) {
  const s = recordStrings.preview;
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  return (
    <View style={styles.wrap}>
      <View style={styles.video}>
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
          {memo !== null ? (
            <View style={styles.memo} pointerEvents="none">
              <AppText variant="body" color={cameraColors.onCamera}>
                {memo}
              </AppText>
            </View>
          ) : null}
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
  // 입력 폼이 함께 보이게 예전(화면 가득)보다 작은 정사각형 칸에 담는다.
  video: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: cameraColors.stage,
  },
  tap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, minHeight: touch.min },
  memo: {
    position: 'absolute',
    top: space.md,
    left: space.md,
    right: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: cameraColors.scrim,
  },
});
