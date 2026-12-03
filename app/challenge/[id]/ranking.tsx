import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '@/components/back-button';
import { Avatar } from '@/components/avatar';
import { LoadingView, MessageView } from '@/components/state';
import { AppText } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import { IconTitle, useChallengeDetail } from '@/src/features/challenges';
import { useAvatarUrls, useGroupMembers } from '@/src/features/groups';
import {
  markLeftMembers,
  metricLabel,
  rankingStrings,
  splitOverBudget,
  useRanking,
  type RankingEntry,
  type RankingType,
} from '@/src/features/ranking';
import { lightColors, radius, space } from '@/src/lib/theme';

// 챌린지 랭킹(RANK-R2~R5, R8, R9, R11). 깊이 3(탭 → 챌린지 상세 → 랭킹).
// 내 행을 강조하고, 같은 순위는 같은 번호로 보여 주며, 예산 초과는 구분선 아래에 배지와 함께 둔다.
// 랭킹이 꺼졌으면 서버가 0행을 주므로 "랭킹이 꺼졌어요"를 보여 준다. 나간·내보낸 참여자는 이름 옆에 "(나감)"(GRP-R16).
export default function RankingScreen() {
  const s = rankingStrings;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  const userId = session?.userId ?? null;
  const detail = useChallengeDetail(id, userId);
  const ranking = useRanking(id);
  // 멤버 목록을 못 읽어도 순위는 그대로 보여 준다(그때는 "(나감)" 표시만 빠진다)
  const members = useGroupMembers(detail.data?.groupId ?? '');
  const avatarUrls = useAvatarUrls((ranking.data ?? []).map((r) => r.avatarPath)).data;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (ranking.isPending || detail.isPending) return <LoadingView label={s.loading} />;
  if (ranking.isError || detail.isError) {
    return (
      <MessageView
        title={s.loadFailed}
        actionLabel={s.retry}
        actionA11y={s.retryLabel}
        onAction={() => {
          void ranking.refetch();
          void detail.refetch();
        }}
      />
    );
  }
  const challenge = detail.data;
  const rows = markLeftMembers(ranking.data, members.data);
  const type: RankingType = challenge?.type ?? 'proof';
  const { within, over } = splitOverBudget(rows);
  const entry = (r: RankingEntry) => (
    <RankingRowView
      r={r}
      type={type}
      unit={challenge?.unit ?? null}
      isMe={r.userId === userId}
      uri={r.avatarPath ? avatarUrls?.[r.avatarPath] : null}
    />
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.backRow}>
          <BackButton accessibilityLabel={s.backLabel} onPress={goBack} />
        </View>
        <View style={styles.titleBlock}>
          <AppText variant="title" accessibilityRole="header">
            {s.title}
          </AppText>
          {challenge ? (
            <AppText variant="body" color={lightColors.textMuted}>
              <IconTitle icon={challenge.icon} title={challenge.myTitle} />
            </AppText>
          ) : null}
        </View>

        {rows.length === 0 ? (
          <View style={styles.emptyBox}>
            <AppText variant="label" accessibilityRole="alert">
              {challenge?.rankingEnabled === false ? s.off : s.empty}
            </AppText>
          </View>
        ) : (
          <View style={styles.group}>
            {within.map((r, i) => (
              <View key={r.userId}>
                {i > 0 ? <View style={styles.divider} /> : null}
                {entry(r)}
              </View>
            ))}
            {over.length > 0 ? (
              <>
                {within.length > 0 ? <View style={styles.overDivider} accessibilityElementsHidden /> : null}
                {over.map((r, i) => (
                  <View key={r.userId}>
                    {i > 0 ? <View style={styles.divider} /> : null}
                    {entry(r)}
                  </View>
                ))}
              </>
            ) : null}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// 랭킹은 보조 기능(core-beliefs 1)이라 메달·큰 숫자 없이 차분하게 보인다. 내 행만 옅은 초록 바탕으로 구분한다.
function RankingRowView({
  r,
  type,
  unit,
  isMe,
  uri,
}: {
  r: RankingEntry;
  type: RankingType;
  unit: string | null;
  isMe: boolean;
  uri: string | null | undefined;
}) {
  const s = rankingStrings;
  const metric = metricLabel(type, r, unit);
  return (
    <View
      accessible
      accessibilityLabel={s.rowLabel(r.rank, r.nickname, metric, isMe)}
      style={[styles.row, isMe && styles.meRow]}
    >
      <AppText variant="label" color={lightColors.textMuted} style={styles.rank}>
        {r.rank}
      </AppText>
      <Avatar name={r.nickname} label={s.avatarLabel(r.nickname)} uri={uri} size={40} />
      <View style={styles.fill}>
        <AppText variant="label">{isMe ? `${r.nickname} (${s.me})` : r.nickname}</AppText>
        <AppText variant="caption" color={r.overBudget ? lightColors.danger : lightColors.textMuted}>
          {metric}
        </AppText>
      </View>
      {r.overBudget ? (
        <AppText variant="caption" weight="bold" color={lightColors.danger}>
          {s.overBudgetBadge}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: lightColors.background },
  content: { paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.lg },
  backRow: { flexDirection: 'row' },
  titleBlock: { gap: space.xs },
  fill: { flex: 1 },
  emptyBox: { backgroundColor: lightColors.surface, borderRadius: radius.lg, padding: space.lg },
  group: { backgroundColor: lightColors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 64,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  meRow: { backgroundColor: lightColors.accentSoft },
  rank: { minWidth: 28, textAlign: 'center' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: lightColors.border, marginLeft: space.lg },
  overDivider: { height: space.xs, backgroundColor: lightColors.surfaceMuted },
});
