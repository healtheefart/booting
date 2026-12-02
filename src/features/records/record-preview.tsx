import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText } from '@/components/ui';
import { cameraColors, lightColors, radius, space } from '@/src/lib/theme';
import { recordStrings } from './strings';

// 미리보기(REC-R4): 클립을 반복 재생하고 "다시 찍기", "다음"을 보여 준다.
// 다음(주 버튼)을 엄지가 닿는 오른쪽 아래에 크게 둔다.
export function RecordPreview({ uri, onRetake, onNext }: { uri: string; onRetake: () => void; onNext: () => void }) {
  const s = recordStrings.preview;
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <AppText variant="title" accessibilityRole="header">
          {s.title}
        </AppText>
      </View>
      <VideoView
        player={player}
        style={styles.video}
        contentFit="contain"
        nativeControls={false}
        accessibilityLabel={s.title}
      />
      <View style={styles.actions}>
        <AppButton
          label={s.retake}
          accessibilityLabel={s.retakeLabel}
          variant="secondary"
          icon="refresh"
          onPress={onRetake}
          style={styles.secondary}
        />
        <AppButton
          label={s.next}
          accessibilityLabel={s.nextLabel}
          icon="forward"
          onPress={onNext}
          style={styles.primary}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  header: { paddingHorizontal: space.screen, paddingVertical: space.md },
  video: {
    flex: 1,
    marginHorizontal: space.screen,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: cameraColors.stage,
  },
  actions: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.screen, paddingVertical: space.lg },
  secondary: { flex: 1 },
  primary: { flex: 2 },
});
