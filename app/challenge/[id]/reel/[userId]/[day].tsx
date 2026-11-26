import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, colors } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import { hasReelEntry, isDayKey, ReelPlayer, reelStrings, useReel } from '@/src/features/reel';
import { SocialSection } from '@/src/features/social';

// 하루 영상 플레이어(REEL-R1~R4, R9~R11). 깊이 3(탭 → 챌린지 상세 → 하루 영상).
// 볼 수 있는 기록이 없으면 안내만 보여 준다(진입점은 기록이 있는 날에만 나온다, REEL-R9).
export default function ReelScreen() {
  const s = reelStrings;
  const { id, userId, day } = useLocalSearchParams<{ id: string; userId: string; day: string }>();
  const router = useRouter();
  const { session } = useSession();
  const query = useReel(id, userId, day, session?.userId ?? null);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const back = (
    <View style={{ flexDirection: 'row', padding: 12 }}>
      <AppButton
        label={s.back}
        accessibilityLabel={s.backLabel}
        background={colors.bg}
        textColor={colors.primary}
        borderColor={colors.border}
        onPress={goBack}
      />
    </View>
  );

  let body;
  if (!isDayKey(day)) {
    body = <MessageView title={s.badDay} />;
  } else if (query.isPending) {
    body = <LoadingView label={s.loading} />;
  } else if (query.isError) {
    body = (
      <MessageView
        title={s.loadFailed}
        actionLabel={s.retry}
        actionA11y={s.retryLabel}
        onAction={() => void query.refetch()}
      />
    );
  } else if (!hasReelEntry(query.data.clips.length)) {
    body = <MessageView title={s.empty} />;
  } else {
    body = <ReelPlayer clips={query.data.clips} fields={query.data.fields} urls={query.data.urls} />;
  }

  const showSocial = isDayKey(day) && query.data !== undefined && hasReelEntry(query.data.clips.length);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      {back}
      <View style={{ flex: 1 }}>{body}</View>
      {showSocial ? (
        <SocialSection
          target={{ type: 'day_reel', userId, challengeId: id, dayKey: day }}
          challengeId={id}
          me={session?.userId ?? null}
        />
      ) : null}
    </SafeAreaView>
  );
}
