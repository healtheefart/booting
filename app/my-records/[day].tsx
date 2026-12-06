import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '@/components/back-button';
import { MessageView, SkeletonList } from '@/components/state';
import { AppText } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import {
  canMergeDay,
  DayDetail,
  dayTitle,
  groupDayClips,
  startDayMerge,
  strings,
  useDayClips,
} from '@/src/features/my-records';
import { useRoomTitles } from '@/src/features/direct';
import { getMergeRunner, isDayKey } from '@/src/features/reel';
import { lightColors, space } from '@/src/lib/theme';

// 날짜 상세(MY-R4, R5). 깊이 2(내 기록 탭 → 날짜 상세), 하루 영상 보기가 3.
// 합치기는 전역 바에서 진행·저장·공유한다. 이 화면은 시작만 한다.
export default function MyRecordsDayScreen() {
  const s = strings;
  const { day } = useLocalSearchParams<{ day: string }>();
  const router = useRouter();
  const { session } = useSession();
  const query = useDayClips(day);
  const [message, setMessage] = useState<string | null>(null);
  const userId = session?.userId ?? null;
  // 1대1 방 기록은 그룹 이름이 없어 상대 이름으로 채운다(GRP-R24)
  const roomTitles = useRoomTitles(userId);
  // 세션이 없으면 내 하루 영상 경로를 만들 수 없으니 [하루 영상 보기]를 그리지 않는다.
  const groups = useMemo(
    () => groupDayClips(query.data?.rows ?? [], roomTitles).map((g) => (userId ? g : { ...g, showReel: false })),
    [query.data, userId, roomTitles],
  );
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/my-records'));

  const onMergeDay = async () => {
    const res = await startDayMerge(getMergeRunner(), day, query.data?.rows ?? []);
    setMessage(res.message);
  };

  let body;
  if (!isDayKey(day)) {
    body = <MessageView title={s.dayBadDay} />;
  } else if (query.isPending) {
    body = <SkeletonList rows={4} label={s.loading} />;
  } else if (query.isError) {
    body = (
      <MessageView
        title={s.loadFailed}
        actionLabel={s.retry}
        actionA11y={s.retryLabel}
        onAction={() => void query.refetch()}
      />
    );
  } else if (groups.length === 0) {
    body = <MessageView title={s.dayEmpty} />;
  } else {
    body = (
      <ScrollView contentContainerStyle={styles.content}>
        <DayDetail
          groups={groups}
          urls={query.data.urls}
          mergeDisabled={!canMergeDay(query.data.rows)}
          message={message}
          onViewReel={(challengeId) => router.push(`/challenge/${challengeId}/reel/${userId}/${day}` as Href)}
          onMergeDay={() => void onMergeDay()}
        />
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <BackButton accessibilityLabel={s.backLabel} onPress={goBack} />
        {isDayKey(day) ? (
          <AppText variant="title" accessibilityRole="header">
            {dayTitle(day)}
          </AppText>
        ) : null}
      </View>
      <View style={styles.flex}>{body}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
    paddingTop: space.sm,
  },
  flex: { flex: 1 },
  content: { padding: space.screen, paddingTop: space.md, gap: space.lg },
});
