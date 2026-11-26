import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
import { CareList, careStrings } from '@/src/features/care';
import { IconTitle } from '@/src/features/challenges';
import { groupStrings, useGroup, useGroupChallenges } from '@/src/features/groups';

// 그룹 홈. M1은 챌린지 목록만 보인다(채팅은 M2). 챌린지를 누르면 챌린지 상세(Task 16).
// [챌린지] [챙겨주기] 구분으로 챙겨주기 목록(CareList)을 고를 수 있다(M3 Task 9, 설계 07 화면).
export default function GroupHomeScreen() {
  const s = groupStrings.home;
  const c = groupStrings.common;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const group = useGroup(id);
  const challenges = useGroupChallenges(id);
  const [tab, setTab] = useState<'challenges' | 'care'>('challenges');

  if (group.isPending) return <LoadingView label={c.loading} />;
  if (group.isError) {
    return (
      <MessageView
        title={c.loadFailed}
        actionLabel={c.retry}
        actionA11y={c.retryLabel}
        onAction={() => void group.refetch()}
      />
    );
  }
  // 멤버가 아니거나(나감) 지워진 그룹은 RLS 때문에 빈 결과가 된다(GRP-R3, R14)
  if (group.data === null) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <MessageView
          title={s.gone}
          body={s.goneBody}
          actionLabel={s.back}
          actionA11y={s.backLabel}
          onAction={() => router.replace('/groups')}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 24, paddingBottom: 8, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <AppButton
            label={s.back}
            accessibilityLabel={s.backLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.border}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/groups'))}
          />
          <View style={{ flex: 1 }} />
          <AppButton
            label={s.info}
            accessibilityLabel={s.infoLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.border}
            onPress={() => router.push({ pathname: '/group-info/[id]', params: { id } })}
          />
        </View>
        <AppText size={24} weight="bold" accessibilityRole="header">
          {group.data.name}
        </AppText>
        <SegmentTabs tab={tab} onChange={setTab} />
        {tab === 'challenges' ? (
          <AppButton
            label={s.createChallenge}
            accessibilityLabel={s.createChallengeLabel}
            onPress={() => router.push({ pathname: '/challenge-new/[groupId]', params: { groupId: id } })}
          />
        ) : null}
      </View>
      {tab === 'care' ? (
        <CareList
          groupId={id}
          onSend={() => router.push({ pathname: '/care-new/[groupId]', params: { groupId: id } })}
          onOpen={(reminderId) =>
            router.push({ pathname: '/group/[id]/care/[reminderId]', params: { id, reminderId } })
          }
        />
      ) : challenges.isPending ? (
        <LoadingView label={c.loading} />
      ) : challenges.isError ? (
        <MessageView
          title={c.loadFailed}
          actionLabel={c.retry}
          actionA11y={c.retryLabel}
          onAction={() => void challenges.refetch()}
        />
      ) : challenges.data.length === 0 ? (
        <MessageView title={s.empty} body={s.emptyBody} />
      ) : (
        <FlatList
          data={challenges.data}
          keyExtractor={(ch) => ch.id}
          contentContainerStyle={{ padding: 24, gap: 12 }}
          renderItem={({ item }) => {
            const period = s.period(item.start_date, item.end_date);
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={s.itemLabel(item.title, s.types[item.type], period)}
                onPress={() => router.push({ pathname: '/challenge/[id]', params: { id: item.id } })}
                style={{
                  minHeight: 64,
                  justifyContent: 'center',
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 12,
                  gap: 2,
                }}
              >
                <AppText size={18} weight="bold">
                  <IconTitle icon={item.icon} title={item.title} />
                </AppText>
                <AppText size={14} color={colors.muted}>
                  {`${s.types[item.type]} · ${period}`}
                </AppText>
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

/** [챌린지] [챙겨주기] 두 칸 구분 버튼. 고른 칸은 채운 색으로 보인다. */
function SegmentTabs({
  tab,
  onChange,
}: {
  tab: 'challenges' | 'care';
  onChange: (tab: 'challenges' | 'care') => void;
}) {
  const t = careStrings.segment;
  const items = [
    { key: 'challenges' as const, label: t.challenges, a11y: t.challengesLabel },
    { key: 'care' as const, label: t.care, a11y: t.careLabel },
  ];
  return (
    <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="tablist">
      {items.map((it) => {
        const selected = tab === it.key;
        return (
          <Pressable
            key={it.key}
            accessibilityRole="tab"
            accessibilityLabel={it.a11y}
            accessibilityState={{ selected }}
            onPress={() => onChange(it.key)}
            style={{
              flex: 1,
              minHeight: 56,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 12,
              borderWidth: 1,
              borderColor: selected ? colors.primary : colors.border,
              backgroundColor: selected ? colors.primary : colors.bg,
            }}
          >
            <AppText weight="bold" color={selected ? colors.onPrimary : colors.primary}>
              {it.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
