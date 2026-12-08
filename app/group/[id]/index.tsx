import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '@/components/back-button';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import { IconTitle } from '@/src/features/challenges';
import {
  ChatRoom,
  chatStrings,
  NotificationsOffBanner,
  replyTargetFromParam,
  useChatMuted,
  type ReplyTarget,
} from '@/src/features/chat';
import {
  directKeys,
  directPartner,
  directStrings,
  isDirectClosedError,
  RoomHeaderTitle,
  roomTitle,
  useDirectRooms,
} from '@/src/features/direct';
import {
  groupStrings,
  memberDisplayName,
  useAvatarUrls,
  useGroup,
  useGroupChallenges,
  useGroupMembers,
} from '@/src/features/groups';
import { noteReplyRoute } from '@/src/features/notes';
import { MemberDayList, type OpenReelTarget } from '@/src/features/reel';
import { ReactionBar } from '@/src/features/social';
import { currentDayKey, dayKeyOf } from '@/src/lib/day-key';
import { lightColors, radius, space } from '@/src/lib/theme';

type Segment = 'challenges' | 'chat';

// 그룹 홈: [챌린지]·[채팅] 구분(03-chat 설계). 챌린지를 누르면 챌린지 상세(Task 16).
// [챌린지] 칸의 챌린지 목록 아래에 그룹 하루 목록(REEL-R15)이 이어진다.
// 채팅 푸시를 누르면 `?tab=chat`으로 열린다(CHAT-R8). OS 알림 권한이 꺼져 있으면 안내 배너(CHAT-R10).
// 1대1 방(GRP-R22~R24): 머리에 상대 이름·아바타, 상대가 나간 방은 입력칸 대신 안내. 채팅 알림을 끈 방은 머리에 "알림 꺼짐"(CHAT-R17).
// 기록 [답장](하루 영상 등)은 `?replyRecord=<기록 id>`로 채팅을 열고 그 기록을 입력창 위에 붙인다. [챌린지] 칸 하루 목록의 [답장]은 같은 화면에서 채팅으로 바꾼다(CHAT-R19).
export default function GroupHomeScreen() {
  const s = groupStrings.home;
  const c = groupStrings.common;
  const { id, tab, replyRecord } = useLocalSearchParams<{ id: string; tab?: string; replyRecord?: string }>();
  const router = useRouter();
  const { session } = useSession();
  const myId = session?.userId ?? null;
  const group = useGroup(id);
  const challenges = useGroupChallenges(id);
  const members = useGroupMembers(id);
  const queryClient = useQueryClient();
  const muted = useChatMuted(id, myId);
  const isDirect = group.data?.kind === 'direct';
  const direct = useDirectRooms(myId, isDirect ? [id] : []);
  const directInfo = isDirect ? direct.data?.[id] : undefined;
  const partnerAvatar = useAvatarUrls([directInfo?.avatar_url ?? null]).data;
  // 보내기가 RLS(42501)로 막히면 상대가 나간 것이므로 방 정보를 다시 읽어 입력칸을 안내로 바꾼다(GRP-R23)
  const onSendError = useCallback(
    (e: unknown) => {
      if (isDirect && isDirectClosedError(e)) void queryClient.invalidateQueries({ queryKey: directKeys.all });
    },
    [isDirect, queryClient],
  );
  const [reply, setReply] = useState<ReplyTarget | null>(() => replyTargetFromParam(replyRecord));
  const [segment, setSegment] = useState<Segment>(reply ? 'chat' : tab === 'chat' ? tab : 'challenges');
  // 이 화면이 열린 채로 다른 기록 [답장]이 오면(쿼리가 바뀌면) 채팅으로 바꾸고 그 기록을 붙인다
  const [seenReplyRecord, setSeenReplyRecord] = useState(replyRecord);
  if (replyRecord !== seenReplyRecord) {
    setSeenReplyRecord(replyRecord);
    const next = replyTargetFromParam(replyRecord);
    if (next) {
      setReply(next);
      setSegment('chat');
    }
  }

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
      <SafeAreaView style={styles.screen}>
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
  const partner = directPartner(directInfo);
  const title = roomTitle({ kind: group.data.kind, name: group.data.name, ...(partner ? { partner } : {}) });
  const avatar = isDirect
    ? { name: title, uri: directInfo?.avatar_url ? (partnerAvatar?.[directInfo.avatar_url] ?? null) : null }
    : null;
  // 상대가 나간 1대1 방은 더 보낼 수 없다(GRP-R23)
  const closedNotice = directInfo?.closed ? directStrings.closed : null;
  // 쪽지 받는 사람으로 고를 수 있는 사람: 나와 나간 사람을 뺀 현재 멤버(NOTE-R1). 판정은 send_note가 다시 한다
  const noteMembers = (members.data ?? [])
    .filter((m) => m.left_at === null && m.user_id !== myId)
    .map((m) => ({ id: m.user_id, name: memberDisplayName(m) }));

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.header}>
          <View style={styles.topBar}>
            <BackButton
              accessibilityLabel={s.backLabel}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/groups'))}
            />
            <View style={styles.flex} />
            <AppButton
              variant="ghost"
              icon="settings"
              label={s.info}
              accessibilityLabel={s.infoLabel}
              onPress={() => router.push({ pathname: '/group-info/[id]', params: { id } })}
            />
          </View>
          <RoomHeaderTitle title={title} muted={muted.data ?? false} avatar={avatar} />
          <NotificationsOffBanner />
          <SegmentTabs value={segment} onChange={setSegment} />
        </View>
        {segment === 'chat' ? (
          myId === null ? null : (
            <ChatRoom
              groupId={id}
              myId={myId}
              nameOf={nameOf}
              onNavigate={(path) => router.push(path as Href)}
              reply={reply}
              onReplyChange={setReply}
              closedNotice={closedNotice}
              onSendError={onSendError}
              notes={{
                direct: isDirect,
                members: noteMembers,
                onOpenReply: (noteId) => router.push(noteReplyRoute(noteId, id) as Href),
              }}
            />
          )
        ) : (
          <ChallengeList
            groupId={id}
            createdDay={dayKeyOf(new Date(group.data.created_at))}
            myId={myId}
            challenges={challenges}
            onOpen={(challengeId) => router.push({ pathname: '/challenge/[id]', params: { id: challengeId } })}
            onCreate={() => router.push({ pathname: '/challenge-new/[groupId]', params: { groupId: id } })}
            onOpenReel={(t) =>
              router.push({
                pathname: '/challenge/[id]/reel/[userId]/[day]',
                params: { id: t.challengeId, userId: t.userId, day: t.day, start: t.recordId },
              })
            }
            onReply={(recordId) => {
              setReply({ kind: 'record', id: recordId });
              setSegment('chat');
            }}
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
  ];
  return (
    <View accessibilityRole="tablist" style={styles.tabTrack}>
      {items.map((item) => {
        const selected = item.key === value;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityLabel={item.a11y}
            accessibilityState={{ selected }}
            onPress={() => onChange(item.key)}
            style={[styles.tab, selected && styles.tabSelected]}
          >
            <AppText variant="label" weight="bold" color={selected ? lightColors.onAccent : lightColors.text}>
              {item.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

// [챌린지] 칸: 챌린지 목록을 머리말로 두고, 그 아래 그룹 하루 목록(REEL-R15)을 한 목록으로 스크롤한다.
// 새 탭이나 화면을 더하지 않는다(원칙 16). 그룹 하루 목록에는 저장·공유가 없다.
function ChallengeList({
  groupId,
  createdDay,
  myId,
  challenges,
  onOpen,
  onCreate,
  onOpenReel,
  onReply,
}: {
  groupId: string;
  /** 그룹을 만든 날(day_key). 하루 목록은 이날까지 거슬러 간다 */
  createdDay: string;
  myId: string | null;
  challenges: ReturnType<typeof useGroupChallenges>;
  onOpen: (challengeId: string) => void;
  onCreate: () => void;
  onOpenReel: (target: OpenReelTarget) => void;
  /** 하루 목록 칸의 기록 [답장](CHAT-R19) */
  onReply: (recordId: string) => void;
}) {
  const s = groupStrings.home;
  const c = groupStrings.common;
  const today = currentDayKey();
  const header = (
    <View style={styles.list}>
      <AppButton label={s.createChallenge} accessibilityLabel={s.createChallengeLabel} onPress={onCreate} />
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
        challenges.data.map((item) => {
          const period = s.period(item.start_date, item.end_date);
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={s.itemLabel(item.title, s.types[item.type], period)}
              onPress={() => onOpen(item.id)}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
              <AppText variant="heading">
                <IconTitle icon={item.icon} title={item.title} />
              </AppText>
              <AppText variant="caption" color={lightColors.textMuted}>
                {`${s.types[item.type]} · ${period}`}
              </AppText>
            </Pressable>
          );
        })
      )}
    </View>
  );
  return (
    <MemberDayList
      key={today}
      scope={{ groupId, challengeId: null }}
      today={today}
      minDay={createdDay}
      onOpenReel={onOpenReel}
      renderReactions={(recordId) => (myId ? <ReactionBar target={{ type: 'record', recordId }} me={myId} /> : null)}
      renderReply={(recordId) => (
        <AppButton
          label={chatStrings.replyRecord}
          accessibilityLabel={chatStrings.replyRecordLabel}
          variant="secondary"
          onPress={() => onReply(recordId)}
        />
      )}
      header={header}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  flex: { flex: 1 },
  header: { paddingHorizontal: space.screen, paddingTop: space.md, paddingBottom: space.sm, gap: space.md },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tabTrack: {
    flexDirection: 'row',
    gap: space.xs,
    padding: space.xs,
    borderRadius: radius.pill,
    backgroundColor: lightColors.surfaceMuted,
  },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  tabSelected: { backgroundColor: lightColors.accent },
  list: { paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.md },
  card: {
    minHeight: 64,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: lightColors.surface,
    borderRadius: radius.lg,
    gap: space.xs,
  },
  pressed: { backgroundColor: lightColors.surfaceMuted },
});
