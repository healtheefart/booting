import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import { chatStrings, formatUnread, useUnreadCounts } from '@/src/features/chat';
import {
  directPartner,
  directStrings,
  roomTitle,
  RoomListItem,
  useDirectRooms,
  useMutedRoomIds,
} from '@/src/features/direct';
import { groupStrings, useAvatarUrls, useMyGroups } from '@/src/features/groups';
import { lightColors, space } from '@/src/lib/theme';

// 그룹 탭: 내가 멤버인 그룹만 보인다(GRP-R2, RLS가 거른다). 그룹을 누르면 그룹 홈, 만들기는 모달.
// 그룹마다 안 읽은 메시지 수 배지(CHAT-R12). 탭이 보일 때마다 다시 읽는다(폴링 없음).
// 1대1 방도 함께 보이고 방 이름 대신 상대 이름·아바타(GRP-R24). 채팅 알림을 끈 방은 "알림 꺼짐"(CHAT-R17, 내 멤버 행만 읽음).
export default function GroupsTab() {
  const s = groupStrings;
  const router = useRouter();
  const groups = useMyGroups();
  const unread = useUnreadCounts();
  const { session } = useSession();
  const myId = session?.userId ?? null;
  const muted = useMutedRoomIds(myId);
  const directIds = (groups.data ?? []).filter((g) => g.kind === 'direct').map((g) => g.id);
  const direct = useDirectRooms(myId, directIds);
  const avatarUrls = useAvatarUrls(Object.values(direct.data ?? {}).map((d) => d.avatar_url)).data;
  const refetchUnread = unread.refetch;
  const refetchMuted = muted.refetch;
  useFocusEffect(
    useCallback(() => {
      void refetchUnread();
      void refetchMuted();
    }, [refetchUnread, refetchMuted]),
  );
  const mutedIds = new Set(muted.data ?? []);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <AppText variant="title" accessibilityRole="header" style={styles.flex}>
          {s.list.title}
        </AppText>
        <AppButton
          icon="add"
          label={s.list.create}
          accessibilityLabel={s.list.createLabel}
          onPress={() => router.push('/group-new')}
        />
      </View>
      {groups.isPending ? (
        <LoadingView label={s.common.loading} />
      ) : groups.isError ? (
        <MessageView
          title={s.common.loadFailed}
          actionLabel={s.common.retry}
          actionA11y={s.common.retryLabel}
          onAction={() => void groups.refetch()}
        />
      ) : groups.data.length === 0 ? (
        <MessageView title={s.list.empty} body={s.list.emptyBody} />
      ) : (
        <FlatList
          data={groups.data}
          keyExtractor={(g) => g.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const badge = formatUnread(unread.data?.[item.id] ?? 0);
            const info = item.kind === 'direct' ? direct.data?.[item.id] : undefined;
            const partner = directPartner(info);
            const title = roomTitle({ kind: item.kind, name: item.name, ...(partner ? { partner } : {}) });
            return (
              <RoomListItem
                title={title}
                a11yLabel={item.kind === 'direct' ? directStrings.openLabel(title) : s.list.itemLabel(title)}
                muted={mutedIds.has(item.id)}
                unread={badge || null}
                unreadLabel={badge ? chatStrings.unreadLabel(badge) : undefined}
                avatar={
                  item.kind === 'direct'
                    ? { name: title, uri: info?.avatar_url ? (avatarUrls?.[info.avatar_url] ?? null) : null }
                    : null
                }
                onPress={() => router.push({ pathname: '/group/[id]', params: { id: item.id } })}
              />
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  header: {
    paddingHorizontal: space.screen,
    paddingTop: space.xl,
    paddingBottom: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  flex: { flex: 1 },
  list: { paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.md },
});
