import { useVideoPlayer, VideoView } from 'expo-video';
import { View } from 'react-native';
import { AppButton, AppText, colors } from '@/components/ui';
import { recordStrings } from './strings';

// 미리보기(REC-R4): 클립을 반복 재생하고 "다시 찍기", "다음"을 보여 준다.
export function RecordPreview({ uri, onRetake, onNext }: { uri: string; onRetake: () => void; onNext: () => void }) {
  const s = recordStrings.preview;
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 16 }}>
        <AppText size={20} weight="bold" accessibilityRole="header">
          {s.title}
        </AppText>
      </View>
      <VideoView
        player={player}
        style={{ flex: 1, backgroundColor: '#000000' }}
        contentFit="contain"
        nativeControls={false}
        accessibilityLabel={s.title}
      />
      <View style={{ flexDirection: 'row', gap: 12, padding: 16 }}>
        <AppButton
          label={s.retake}
          accessibilityLabel={s.retakeLabel}
          background={colors.bg}
          textColor={colors.primary}
          borderColor={colors.border}
          onPress={onRetake}
          style={{ flex: 1 }}
        />
        <AppButton label={s.next} accessibilityLabel={s.nextLabel} onPress={onNext} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
