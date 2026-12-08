import { useNavigation, useRouter, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNotice } from '@/components/notice';
import { MessageView, SkeletonList } from '@/components/state';
import { AppButton, AppText } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import { useChallengeCards } from '@/src/features/challenge-tab';
import {
  addMonths,
  calendarLayout,
  challengeInfoOf,
  initialView,
  listDayStrips,
  listLayout,
  listRowView,
  mergePendingIntoList,
  mergePendingIntoMonth,
  monthFillLevels,
  MonthCalendar,
  onDayPress,
  RecordListItem,
  serverStatus,
  strings,
  useMonthRecords,
  usePrefetchAdjacentMonths,
  useRecordsList,
} from '@/src/features/my-records';
import { useRoomTitles } from '@/src/features/direct';
import { isDayKey } from '@/src/features/reel';
import { recordStrings, useDeleteRecord, useUploadJobs } from '@/src/features/records';
import { currentDayKey } from '@/src/lib/day-key';
import { lightColors, radius, shadow, space, touch } from '@/src/lib/theme';

// 내 기록 탭(MY-R1~R3, R7, R8). 열면 항상 이번 달 캘린더이고 마지막 보기는 기억하지 않는다.
// 푸시로 들어오면(day 파라미터, 푸시 처리기 연결은 M2) 그 날짜의 달을 열고 그 날짜를 고른다.
type View_ = 'calendar' | 'list';

export default function MyRecordsScreen() {
  const s = strings;
  const router = useRouter();
  const navigation = useNavigation();
  const { session } = useSession();
  const userId = session?.userId ?? null;
  const { day } = useLocalSearchParams<{ day?: string }>();
  const pushDay = day && isDayKey(day) ? day : null;

  const [view, setView] = useState<View_>('calendar');
  const [month, setMonth] = useState(() => initialView(new Date(), pushDay).month);
  const [selectedDay, setSelectedDay] = useState<string | null>(() => initialView(new Date(), pushDay).selectedDay);

  // 푸시로 들어오면 그 날짜의 달 캘린더를 열고 그 날짜를 고른다(MY-R8). 같은 날짜로 또 들어와도 다시 열리게,
  // 쓴 파라미터는 지우고 처리한 날짜 기록도 비운다. 상태 바꾸기는 그리는 중에 한 번만 한다(effect 안에서 하지 않는다).
  const [handledPush, setHandledPush] = useState<string | null>(null);
  if (pushDay !== handledPush) {
    setHandledPush(pushDay);
    if (pushDay !== null) {
      const v = initialView(new Date(), pushDay);
      setView('calendar');
      setMonth(v.month);
      setSelectedDay(v.selectedDay);
    }
  }
  useEffect(() => {
    if (pushDay !== null) router.setParams({ day: undefined });
  }, [pushDay, router]);

  // 다른 탭으로 옮겨 가면 다음에 열 때 다시 이번 달 캘린더가 되게 되돌린다(MY-R8).
  // 날짜 상세처럼 이 탭 위에 화면이 쌓이는 것은 탭을 떠난 게 아니므로 되돌리지 않는다(탭 묶음의 선택 탭으로 가린다).
  useEffect(
    () =>
      navigation.addListener('blur', () => {
        const state = navigation.getState();
        if (state?.routes[state.index]?.name === 'my-records') return;
        const v = initialView(new Date(), null);
        setView(v.view);
        setMonth(v.month);
        setSelectedDay(v.selectedDay);
      }),
    [navigation],
  );

  const now = new Date();
  const today = currentDayKey(now);
  const jobs = useUploadJobs(userId);
  const cards = useChallengeCards(userId);
  // 1대1 방 기록은 그룹 이름이 없어 상대 이름으로 채운다(GRP-R24)
  const roomTitles = useRoomTitles(userId);
  const info = useMemo(() => challengeInfoOf(cards.data, roomTitles), [cards.data, roomTitles]);
  const monthQuery = useMonthRecords(month);
  usePrefetchAdjacentMonths(month);
  const listQuery = useRecordsList(view === 'list');
  const removeRecord = useDeleteRecord();
  const notify = useNotice();

  // 내 기록 삭제(REC-R12): 카드 길게 누르기 → 확인 → 삭제. 목록·진행률·랭킹·하루 영상은 recordDeletedKeys로 다시 읽는다.
  const confirmDelete = (target: { recordId: string; challengeId: string }) => {
    if (removeRecord.isPending) return; // 지우는 중에 다시 길게 누르면 무시(두 번째 호출이 실패로 보이지 않게)
    const m = recordStrings.manage;
    Alert.alert(m.confirmTitle, m.confirmBody, [
      { text: m.confirmNo, style: 'cancel' },
      {
        text: m.confirmYes,
        style: 'destructive',
        onPress: () => {
          removeRecord.mutateAsync(target).catch(() => notify.show(m.failed, 'error'));
        },
      },
    ]);
  };

  const cells = useMemo(
    () => (userId ? mergePendingIntoMonth(monthQuery.data ?? [], jobs, info, month, userId) : {}),
    [monthQuery.data, jobs, info, month, userId],
  );
  // 날짜 칸 채움 단계(디자인 중심 1): 그날 서버 기록 수 합, 서버에 없으면 올리는 중 챌린지 수
  const fillLevels = useMemo(() => monthFillLevels(monthQuery.data ?? [], cells), [monthQuery.data, cells]);
  const listItems = useMemo(() => {
    if (!userId) return [];
    const rows = (listQuery.data?.pages ?? []).flatMap((p) => p.rows);
    return mergePendingIntoList(rows, jobs, info, userId);
  }, [listQuery.data, jobs, info, userId]);
  const urls = useMemo(
    () => Object.assign({}, ...(listQuery.data?.pages ?? []).map((p) => p.urls)) as Record<string, string>,
    [listQuery.data],
  );
  // 목록 썸네일 띠(디자인 중심 1): 이미 받은 행과 서명 URL로만 그린다
  const strips = useMemo(() => listDayStrips(listItems, urls), [listItems, urls]);

  const goMonth = (n: number) => {
    setMonth((m) => addMonths(m, n));
    setSelectedDay(null);
  };
  const openDay = (dayKey: string, hasRecords: boolean) => {
    if (hasRecords) setSelectedDay(dayKey); // 기록 없는 칸은 눌러도 선택 테두리가 생기지 않는다
    const r = onDayPress(dayKey, hasRecords);
    if (r.navigate) router.push(r.href as Href);
  };

  const toggle = (
    <View accessibilityRole="radiogroup" accessibilityLabel={s.viewGroupLabel} style={styles.toggle}>
      {(
        [
          { value: 'calendar', label: s.calendar, a11y: s.calendarLabel },
          { value: 'list', label: s.list, a11y: s.listLabel },
        ] as const
      ).map((o) => {
        const selected = o.value === view;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={o.a11y}
            accessibilityState={{ selected }}
            onPress={() => setView(o.value)}
            style={[styles.toggleOption, selected && styles.toggleSelected]}
          >
            <AppText variant="label" color={selected ? lightColors.accent : lightColors.textMuted}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );

  const failed = (retry: () => void) => (
    <MessageView title={s.loadFailed} actionLabel={s.retry} actionA11y={s.retryLabel} onAction={retry} />
  );

  // 서버 조회가 끝나지 않거나 실패해도(오프라인) 캘린더·달 넘기기·올리는 중 항목은 그대로 그리고, 안내만 그 안에 둔다(MY-R7).
  const notice = (kind: 'loading' | 'error' | null, retry: () => void) => {
    if (kind === null) return null;
    if (kind === 'loading') {
      return (
        <AppText variant="caption" color={lightColors.textMuted} style={styles.noticeText}>
          {s.loading}
        </AppText>
      );
    }
    return (
      <View style={styles.notice}>
        <AppText variant="body" color={lightColors.textMuted} style={styles.center}>
          {s.loadFailed}
        </AppText>
        <AppButton label={s.retry} accessibilityLabel={s.retryLabel} onPress={retry} />
      </View>
    );
  };

  const items = listItems;
  const listState = listLayout(serverStatus(listQuery), items.length);
  let body;
  if (view === 'calendar') {
    const layout = calendarLayout(serverStatus(monthQuery), cells);
    body = (
      <ScrollView contentContainerStyle={styles.content}>
        <MonthCalendar
          month={month}
          cells={cells}
          fillLevels={fillLevels}
          today={today}
          selectedDay={selectedDay}
          onPrev={() => goMonth(-1)}
          onNext={() => goMonth(1)}
          onDayPress={openDay}
        />
        {notice(layout.notice, () => void monthQuery.refetch())}
      </ScrollView>
    );
  } else if (listState.kind === 'loading') {
    body = <SkeletonList rows={4} label={s.loading} />;
  } else if (listState.kind === 'error') {
    body = failed(() => void listQuery.refetch());
  } else if (listState.kind === 'empty') {
    body = (
      <MessageView
        title={s.emptyList}
        body={s.emptyListBody}
        actionLabel={s.emptyListAction}
        actionA11y={s.emptyListActionLabel}
        onAction={() => router.navigate('/')}
      />
    );
  } else {
    body = (
      <FlatList
        data={items}
        keyExtractor={(item) => (item.kind === 'pending' ? `pending-${item.job.id}` : item.row.record_id)}
        contentContainerStyle={styles.listContent}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (listQuery.hasNextPage && !listQuery.isFetchingNextPage) void listQuery.fetchNextPage();
        }}
        ListHeaderComponent={notice(listState.notice, () => void listQuery.refetch()) ?? undefined}
        ListFooterComponent={
          listQuery.isFetchingNextPage ? (
            <AppText variant="caption" color={lightColors.textMuted} style={styles.noticeText}>
              {s.loadingMore}
            </AppText>
          ) : undefined
        }
        renderItem={({ item, index }) => {
          const v = listRowView(item, urls, roomTitles);
          const target = v.deleteTarget;
          return (
            <RecordListItem
              view={v}
              strip={strips[index] ?? null}
              onLongPress={target ? () => confirmDelete(target) : undefined}
              longPressLabel={recordStrings.manage.deleteEntryLabel}
            />
          );
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <AppText variant="title" accessibilityRole="header">
          {s.title}
        </AppText>
        {toggle}
      </View>
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  header: { paddingHorizontal: space.screen, paddingTop: space.lg, gap: space.md },
  toggle: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    gap: space.xs,
    padding: space.xs,
    marginBottom: space.md,
    borderRadius: radius.pill,
    backgroundColor: lightColors.surfaceMuted,
  },
  toggleOption: {
    minHeight: touch.min,
    minWidth: touch.min,
    paddingHorizontal: space.lg,
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  toggleSelected: { backgroundColor: lightColors.surface, ...shadow.card },
  content: { paddingHorizontal: space.screen, paddingBottom: space.xl },
  listContent: { paddingHorizontal: space.screen, paddingBottom: space.xl, gap: space.md },
  notice: { alignItems: 'center', gap: space.sm, padding: space.md },
  noticeText: { textAlign: 'center', padding: space.md },
  center: { textAlign: 'center' },
});
