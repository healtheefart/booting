import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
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
      key={r.userId}
      r={r}
      type={type}
      unit={challenge?.unit ?? null}
      isMe={r.userId === userId}
      uri={r.avatarPath ? avatarUrls?.[r.avatarPath] : null}
    />
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }}>
        <View style={{ flexDirection: 'row' }}>
          <AppButton
            label={s.back}
            accessibilityLabel={s.backLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.border}
            onPress={goBack}
          />
        </View>
        <AppText size={24} weight="bold" accessibilityRole="header">
          {s.title}
        </AppText>
        {challenge ? (
          <AppText color={colors.muted}>
            <IconTitle icon={challenge.icon} title={challenge.myTitle} />
          </AppText>
        ) : null}

        {rows.length === 0 ? (
          <AppText weight="bold" accessibilityRole="alert">
            {challenge?.rankingEnabled === false ? s.off : s.empty}
          </AppText>
        ) : (
          <View style={{ gap: 8 }}>
            {within.map(entry)}
            {over.length > 0 ? (
              <View style={{ gap: 8 }}>
                {within.length > 0 ? (
                  <View style={{ height: 1, backgroundColor: colors.border }} accessibilityElementsHidden />
                ) : null}
                {over.map(entry)}
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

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
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 64,
        padding: 12,
        borderWidth: isMe ? 2 : 1,
        borderColor: isMe ? colors.primary : colors.border,
        borderRadius: 12,
      }}
    >
      <AppText size={20} weight="bold" style={{ minWidth: 32, textAlign: 'center' }}>
        {r.rank}
      </AppText>
      <Avatar name={r.nickname} label={s.avatarLabel(r.nickname)} uri={uri} size={44} />
      <View style={{ flex: 1 }}>
        <AppText weight="bold">{isMe ? `${r.nickname} (${s.me})` : r.nickname}</AppText>
        <AppText color={r.overBudget ? colors.error : colors.muted}>{metric}</AppText>
      </View>
      {r.overBudget ? (
        <AppText size={14} weight="bold" color={colors.error}>
          {s.overBudgetBadge}
        </AppText>
      ) : null}
    </View>
  );
}
