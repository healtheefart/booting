import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MessageView, SkeletonList } from '@/components/state';
import { FadeInUp } from '@/components/motion';
import { AppText, CircleButton, ScreenHeader, TintPanel } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import {
  cardsWakeAt,
  cardView,
  ChallengeCard,
  emptyMessage,
  filterCards,
  screenStrings,
  sortCards,
  useChallengeCards,
  useRefreshOnActive,
  type CardFilter,
  type ChallengeCardRow,
} from '@/src/features/challenge-tab';
import { useRoomTitles } from '@/src/features/direct';
import { uploadStatus, usePrefetchRecordContexts, useUploadJobs } from '@/src/features/records';
import { currentDayKey } from '@/src/lib/day-key';
import { lightColors, radius, shadow, space, touch } from '@/src/lib/theme';
import { useRerenderAt } from '@/src/lib/wake';

// 챌린지 탭(CTAB-R1~R10): 앱을 열면 첫 화면. 모든 그룹의 내 챌린지를 모아 보고 카드에서 바로 기록한다.
// 기록하기는 앱을 연 뒤 1번 누르면 촬영 모달이 열린다(core-beliefs 16).
const FILTERS: { value: CardFilter; label: string }[] = [
  { value: 'all', label: screenStrings.filterAll },
  { value: 'proof', label: screenStrings.filterProof },
  { value: 'budget', label: screenStrings.filterBudget },
  { value: 'accumulate', label: screenStrings.filterAccumulate },
];

// 스크롤로 뒤늦게 그려지는 카드가 오래 비어 보이지 않게 늦춤은 처음 몇 장까지만 쌓는다.
const STAGGER_MAX = 5;

const uploadLabelOf = (state: 'pending' | 'uploading' | 'stalled' | 'rejected') => uploadStatus({ state }).label;

export default function ChallengeTabScreen() {
  const s = screenStrings;
  const router = useRouter();
  const { session } = useSession();
  const userId = session?.userId ?? null;
  const query = useChallengeCards(userId);
  const jobs = useUploadJobs(userId);
  // 1대1 방 챌린지는 그룹 이름이 없어 상대 이름으로 채운다(GRP-R24)
  const roomTitles = useRoomTitles(userId);
  // 마지막에 고른 칩은 기억하지 않는다(CTAB-R10).
  const [filter, setFilter] = useState<CardFilter>('all');
  useRefreshOnActive(query.refetch);

  const now = new Date();
  const today = currentDayKey(now);
  const all = query.data;
  // 기록 제한이 풀리거나 하루가 바뀌는(KST 04:00) 시각에 한 번 다시 그려 버튼을 다시 판정한다(CTAB-R4, 폴링 없음).
  const wakeAt = all ? cardsWakeAt(all, jobs, now) : null;
  useRerenderAt(wakeAt);
  // FlatList는 data·extraData가 바뀔 때만 카드를 다시 그린다. 다시 판정할 시각이 바뀌면 카드도 다시 그린다.
  const listExtra = useMemo(() => ({ jobs, wakeAt }), [jobs, wakeAt]);
  // 끝나지 않은 참여 챌린지의 촬영 문맥을 미리 받아 기기에 저장한다(오프라인 촬영, REC-R6, #75).
  const capturable = useMemo(
    () => (all ?? []).filter((c) => c.end_date >= today).map((c) => c.challenge_id),
    [all, today],
  );
  usePrefetchRecordContexts(userId, capturable, query.dataUpdatedAt);
  const visible = useMemo(() => (all ? sortCards(filterCards(all, filter), today) : []), [all, filter, today]);
  // 지금 정렬에서 가장 먼저 오는 챌린지는 맨 위 옅은 파랑 면에 크게, 나머지는 흰 카드 목록으로 보인다.
  const first = visible[0];
  const rest = useMemo(() => visible.slice(1), [visible]);

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={s.filterGroupLabel}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
      >
        {FILTERS.map((f) => {
          const selected = f.value === filter;
          return (
            <Pressable
              key={f.value}
              accessibilityRole="radio"
              accessibilityLabel={s.filterLabel(f.label)}
              accessibilityState={{ selected }}
              onPress={() => setFilter(f.value)}
              style={{
                minHeight: touch.min,
                minWidth: touch.min,
                paddingHorizontal: space.lg,
                justifyContent: 'center',
                alignItems: 'center',
                borderRadius: radius.pill,
                backgroundColor: selected ? lightColors.accent : lightColors.surface,
                ...(selected ? null : shadow.card),
              }}
            >
              <AppText variant="label" weight="bold" color={selected ? lightColors.onAccent : lightColors.textMuted}>
                {f.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  let body;
  if (query.isPending && userId !== null) {
    body = <SkeletonList rows={3} label={s.loading} />;
  } else if (query.isError) {
    body = (
      <MessageView
        title={s.loadFailed}
        actionLabel={s.retry}
        actionA11y={s.retryLabel}
        onAction={() => void query.refetch()}
      />
    );
  } else if (all && all.length === 0) {
    // 참여 중인 챌린지가 없다: 그룹으로 가서 만들거나 참여하라고 안내한다(CTAB-R7, 만들기는 그룹 안에서만 CTAB-R9).
    body = (
      <MessageView
        title={emptyMessage('all')}
        actionLabel={s.goGroups}
        actionA11y={s.goGroupsLabel}
        onAction={() => router.push('/groups')}
      />
    );
  } else {
    const renderCard = (item: ChallengeCardRow, featured?: boolean) => (
      <CardItem item={item} featured={featured} jobs={jobs} now={now} roomTitles={roomTitles} />
    );
    body = (
      <FlatList
        data={rest}
        extraData={listExtra}
        keyExtractor={(row) => row.challenge_id}
        contentContainerStyle={{ paddingHorizontal: space.screen, paddingBottom: space.xl, gap: space.md }}
        ListHeaderComponent={
          first ? (
            <FadeInUp>
              <TintPanel tone="blue">{renderCard(first, true)}</TintPanel>
            </FadeInUp>
          ) : undefined
        }
        ListEmptyComponent={
          first ? undefined : (
            <AppText variant="body" color={lightColors.textMuted} style={{ textAlign: 'center', padding: space.xl }}>
              {emptyMessage(filter)}
            </AppText>
          )
        }
        renderItem={({ item, index }) => (
          <FadeInUp index={Math.min(index + 1, STAGGER_MAX)}>{renderCard(item)}</FadeInUp>
        )}
      />
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: lightColors.background }}>
      <ScreenHeader
        large
        title={s.title}
        right={
          <CircleButton icon="settings" accessibilityLabel={s.settingsLabel} onPress={() => router.push('/settings')} />
        }
      />
      <View style={{ paddingHorizontal: space.screen }}>{header}</View>
      {body}
    </SafeAreaView>
  );
}

// 카드 한 장. 카드 뷰 계산을 화면 렌더 밖(자식 컴포넌트)에서 해서 목록 값이 바뀌지 않음을 컴파일러가 알 수 있게 한다.
function CardItem({
  item,
  featured,
  jobs,
  now,
  roomTitles,
}: {
  item: ChallengeCardRow;
  featured?: boolean;
  jobs: ReturnType<typeof useUploadJobs>;
  now: Date;
  roomTitles: Readonly<Record<string, string>>;
}) {
  const router = useRouter();
  return (
    <ChallengeCard
      featured={featured}
      view={cardView(item, jobs, now, uploadLabelOf, roomTitles)}
      onOpen={() => router.push({ pathname: '/challenge/[id]', params: { id: item.challenge_id } })}
      onRecord={() => router.push({ pathname: '/record/[challengeId]', params: { challengeId: item.challenge_id } })}
    />
  );
}
