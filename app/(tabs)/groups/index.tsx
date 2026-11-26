import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
import { chatStrings, formatUnread, useUnreadCounts } from '@/src/features/chat';
import { groupStrings, useMyGroups } from '@/src/features/groups';

// 그룹 탭: 내가 멤버인 그룹만 보인다(GRP-R2, RLS가 거른다). 그룹을 누르면 그룹 홈, 만들기는 모달.
// 그룹마다 안 읽은 메시지 수 배지(CHAT-R12). 탭이 보일 때마다 다시 읽는다(폴링 없음).
export default function GroupsTab() {
  const s = groupStrings;
  const router = useRouter();
  const groups = useMyGroups();
  const unread = useUnreadCounts();
  const refetchUnread = unread.refetch;
  useFocusEffect(
    useCallback(() => {
      void refetchUnread();
    }, [refetchUnread]),
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 24, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <AppText size={24} weight="bold" accessibilityRole="header" style={{ flex: 1 }}>
          {s.list.title}
        </AppText>
        <AppButton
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
          contentContainerStyle={{ padding: 24, gap: 12 }}
          renderItem={({ item }) => {
            const badge = formatUnread(unread.data?.[item.id] ?? 0);
            const label = s.list.itemLabel(item.name);
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={badge ? `${label}, ${chatStrings.unreadLabel(badge)}` : label}
                onPress={() => router.push({ pathname: '/group/[id]', params: { id: item.id } })}
                style={{
                  minHeight: 64,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 16,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 12,
                }}
              >
                <AppText size={18} weight="bold" style={{ flex: 1 }}>
                  {item.name}
                </AppText>
                {badge ? (
                  <View
                    style={{
                      minWidth: 28,
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                      borderRadius: 14,
                      alignItems: 'center',
                      backgroundColor: colors.error,
                    }}
                  >
                    <AppText size={14} weight="bold" color={colors.onPrimary}>
                      {badge}
                    </AppText>
                  </View>
                ) : null}
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
