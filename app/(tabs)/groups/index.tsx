import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText } from '@/components/ui';
import { chatStrings, formatUnread, useUnreadCounts } from '@/src/features/chat';
import { groupStrings, useMyGroups } from '@/src/features/groups';
import { lightColors, radius, space, touch } from '@/src/lib/theme';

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
            const label = s.list.itemLabel(item.name);
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={badge ? `${label}, ${chatStrings.unreadLabel(badge)}` : label}
                onPress={() => router.push({ pathname: '/group/[id]', params: { id: item.id } })}
                style={({ pressed }) => [styles.card, pressed && styles.pressed]}
              >
                <AppText variant="heading" style={styles.flex}>
                  {item.name}
                </AppText>
                {badge ? (
                  // 안 읽은 수는 행 레이블에 이미 있어 배지는 장식으로 숨긴다
                  <View
                    style={styles.badge}
                    importantForAccessibility="no-hide-descendants"
                    accessibilityElementsHidden
                  >
                    <AppText variant="caption" weight="bold" color={lightColors.onDanger}>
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
  card: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: lightColors.surface,
    borderRadius: radius.lg,
  },
  pressed: { backgroundColor: lightColors.surfaceMuted },
  badge: {
    minWidth: touch.min - space.lg,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs / 2,
    borderRadius: radius.pill,
    alignItems: 'center',
    backgroundColor: lightColors.danger,
  },
});
