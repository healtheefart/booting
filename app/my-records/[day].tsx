import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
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
import { getMergeRunner, isDayKey } from '@/src/features/reel';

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
  // 세션이 없으면 내 하루 영상 경로를 만들 수 없으니 [하루 영상 보기]를 그리지 않는다.
  const groups = useMemo(
    () => groupDayClips(query.data?.rows ?? []).map((g) => (userId ? g : { ...g, showReel: false })),
    [query.data, userId],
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
  } else if (groups.length === 0) {
    body = <MessageView title={s.dayEmpty} />;
  } else {
    body = (
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
        <AppButton
          label={s.back}
          accessibilityLabel={s.backLabel}
          background={colors.bg}
          textColor={colors.primary}
          borderColor={colors.border}
          onPress={goBack}
        />
        {isDayKey(day) ? (
          <AppText size={20} weight="bold" accessibilityRole="header">
            {dayTitle(day)}
          </AppText>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>{body}</View>
    </SafeAreaView>
  );
}
