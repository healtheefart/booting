import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import { CareList, careStrings } from '@/src/features/care';
import { IconTitle } from '@/src/features/challenges';
import { ChatRoom, chatStrings, NotificationsOffBanner } from '@/src/features/chat';
import { groupStrings, memberDisplayName, useGroup, useGroupChallenges, useGroupMembers } from '@/src/features/groups';

type Segment = 'challenges' | 'chat' | 'care';

// 그룹 홈: [챌린지]·[채팅]·[챙겨주기] 구분(03-chat·07-care 설계). 챌린지를 누르면 챌린지 상세(Task 16).
// 채팅 푸시를 누르면 `?tab=chat`, 챙겨주기 그만 받기 통보를 누르면 `?tab=care`로 열린다(CHAT-R8, CARE-R9). OS 알림 권한이 꺼져 있으면 안내 배너(CHAT-R10).
export default function GroupHomeScreen() {
  const s = groupStrings.home;
  const c = groupStrings.common;
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const router = useRouter();
  const { session } = useSession();
  const myId = session?.userId ?? null;
  const group = useGroup(id);
  const challenges = useGroupChallenges(id);
  const members = useGroupMembers(id);
  const [segment, setSegment] = useState<Segment>(tab === 'chat' || tab === 'care' ? tab : 'challenges');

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
          title={s.deleted}
          body={s.goneBody}
          actionLabel={s.back}
          actionA11y={s.backLabel}
          onAction={() => router.replace('/groups')}
        />
      </SafeAreaView>
    );
  }

  // 보낸 사람 이름: 나간 멤버는 "(나감)"(GRP-R16), 모르는 사람은 대체 이름
  const names = new Map((members.data ?? []).map((m) => [m.user_id, memberDisplayName(m)]));
  const nameOf = (userId: string | null) => (userId ? names.get(userId) : undefined) ?? chatStrings.unknownSender;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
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
          <NotificationsOffBanner />
          <SegmentTabs value={segment} onChange={setSegment} />
        </View>
        {segment === 'chat' ? (
          myId === null ? null : (
            <ChatRoom groupId={id} myId={myId} nameOf={nameOf} onNavigate={(path) => router.push(path as Href)} />
          )
        ) : segment === 'care' ? (
          <CareList
            groupId={id}
            onSend={() => router.push({ pathname: '/care-new/[groupId]', params: { groupId: id } })}
            onOpen={(reminderId) =>
              router.push({ pathname: '/group/[id]/care/[reminderId]', params: { id, reminderId } })
            }
          />
        ) : (
          <ChallengeList
            challenges={challenges}
            onOpen={(challengeId) => router.push({ pathname: '/challenge/[id]', params: { id: challengeId } })}
            onCreate={() => router.push({ pathname: '/challenge-new/[groupId]', params: { groupId: id } })}
          />
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function SegmentTabs({ value, onChange }: { value: Segment; onChange: (v: Segment) => void }) {
  const t = chatStrings.segment;
  const items: { key: Segment; label: string; a11y: string }[] = [
    { key: 'challenges', label: t.challenges, a11y: t.challengesLabel },
    { key: 'chat', label: t.chat, a11y: t.chatLabel },
    { key: 'care', label: careStrings.segment.care, a11y: careStrings.segment.careLabel },
  ];
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 8 }}>
      {items.map((item) => {
        const selected = item.key === value;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityLabel={item.a11y}
            accessibilityState={{ selected }}
            onPress={() => onChange(item.key)}
            style={{
              flex: 1,
              minHeight: 48,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 12,
              borderWidth: 1,
              borderColor: selected ? colors.primary : colors.border,
              backgroundColor: selected ? colors.primary : colors.bg,
            }}
          >
            <AppText weight="bold" color={selected ? colors.onPrimary : colors.text}>
              {item.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

function ChallengeList({
  challenges,
  onOpen,
  onCreate,
}: {
  challenges: ReturnType<typeof useGroupChallenges>;
  onOpen: (challengeId: string) => void;
  onCreate: () => void;
}) {
  const s = groupStrings.home;
  const c = groupStrings.common;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 24, paddingTop: 8 }}>
        <AppButton label={s.createChallenge} accessibilityLabel={s.createChallengeLabel} onPress={onCreate} />
      </View>
      {challenges.isPending ? (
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
                onPress={() => onOpen(item.id)}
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
    </View>
  );
}
