import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import {
  canShareReel,
  getMergeRunner,
  hasReelEntry,
  isDayKey,
  ReelPlayer,
  reelStrings,
  startReelMerge,
  useReel,
  useReelTitle,
} from '@/src/features/reel';
import { SocialSection } from '@/src/features/social';

// 하루 영상 플레이어(REEL-R1~R4, R9~R11). 깊이 3(탭 → 챌린지 상세 → 하루 영상).
// 볼 수 있는 기록이 없으면 안내만 보여 준다(진입점은 기록이 있는 날에만 나온다, REEL-R9).
export default function ReelScreen() {
  const s = reelStrings;
  const { id, userId, day } = useLocalSearchParams<{ id: string; userId: string; day: string }>();
  const router = useRouter();
  const { session } = useSession();
  const query = useReel(id, userId, day, session?.userId ?? null);
  const titleQuery = useReelTitle(id, userId, day, session?.userId ?? null);
  // 다시 보기는 플레이어를 새로 그려 처음부터 재생한다.
  const [replayCount, setReplayCount] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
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
    body = <ReelPlayer key={replayCount} clips={query.data.clips} fields={query.data.fields} urls={query.data.urls} />;
  }

  // 다시 보기: 서명 URL이 오래됐을 수 있어 새로 받은 뒤 처음부터 다시 그린다(받지 못해도 지금 URL로 다시 보여 준다).
  const replay = async () => {
    await query.refetch();
    setReplayCount((n) => n + 1);
  };
  const start = async (intent: 'save' | 'share') => {
    setNotice(null);
    const res = await startReelMerge(getMergeRunner(), {
      challengeId: id,
      userId,
      dayKey: day,
      title: titleQuery.data ?? null,
      intent,
    });
    setNotice(res.message);
  };
  const showActions = isDayKey(day) && query.data !== undefined && hasReelEntry(query.data.clips.length);
  // 제목을 읽는 동안은 기다린다(못 읽으면 대체 제목으로 진행).
  const canStart = showActions && canShareReel(query.data?.clips ?? []) && !titleQuery.isPending;
  const showSocial = isDayKey(day) && query.data !== undefined && hasReelEntry(query.data.clips.length);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      {back}
      <View style={{ flex: 1 }}>{body}</View>
      {showActions ? (
        <View style={{ padding: 12, gap: 8 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <AppButton
              label={reelStrings.replay}
              accessibilityLabel={reelStrings.replayLabel}
              background={colors.bg}
              textColor={colors.primary}
              borderColor={colors.border}
              onPress={() => void replay()}
            />
            <AppButton
              label={reelStrings.save}
              accessibilityLabel={reelStrings.saveLabel}
              disabled={!canStart}
              onPress={() => void start('save')}
            />
            <AppButton
              label={reelStrings.share}
              accessibilityLabel={reelStrings.shareLabel}
              disabled={!canStart}
              onPress={() => void start('share')}
            />
          </View>
          {notice ? (
            <AppText size={14} color={colors.muted} accessibilityLiveRegion="polite">
              {notice}
            </AppText>
          ) : null}
        </View>
      ) : null}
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
