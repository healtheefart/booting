import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { Avatar } from '@/components/avatar';
import { AppButton, AppText } from '@/components/ui';
import {
  errorMessage,
  groupStrings,
  isGroupGone,
  RpcError,
  useAvatarUrls,
  useGroupBans,
  useUnbanMember,
} from '@/src/features/groups';
import { lightColors, radius, space } from '@/src/lib/theme';

// 내보낸 멤버(모달, 방장 전용): 목록과 해제(GRP-R20). 해제하면 초대 링크로 다시 들어올 수 있다.
export default function GroupBansScreen() {
  const s = groupStrings.bans;
  const c = groupStrings.common;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const bans = useGroupBans(id);
  const unban = useUnbanMember();
  const avatarUrls = useAvatarUrls((bans.data ?? []).map((b) => b.avatar_url)).data;
  const [error, setError] = useState<string | null>(null);

  const doUnban = async (userId: string) => {
    setError(null);
    try {
      await unban.mutateAsync({ groupId: id, userId });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (bans.isPending) return <LoadingView label={c.loading} />;
  if (bans.isError) {
    // 그룹이 지워졌거나 방장이 아니면(not_owner) 다시 시도 대신 닫기만 준다
    const gone = isGroupGone(bans.error, undefined);
    const notOwner = bans.error instanceof RpcError && bans.error.code === 'not_owner';
    const closeOnly = gone || notOwner;
    return (
      <MessageView
        title={gone ? groupStrings.home.deleted : errorMessage(bans.error)}
        actionLabel={closeOnly ? c.close : c.retry}
        actionA11y={closeOnly ? s.closeLabel : c.retryLabel}
        onAction={() => (closeOnly ? router.back() : void bans.refetch())}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <AppText variant="title" accessibilityRole="header" style={styles.fill}>
            {s.title}
          </AppText>
          <AppButton
            label={c.close}
            accessibilityLabel={s.closeLabel}
            variant="ghost"
            icon="close"
            onPress={() => router.back()}
          />
        </View>
        {error ? (
          <AppText color={lightColors.danger} accessibilityRole="alert">
            {error}
          </AppText>
        ) : null}
        {bans.data.length === 0 ? (
          <AppText variant="body" color={lightColors.textMuted}>
            {s.empty}
          </AppText>
        ) : (
          <View style={styles.group}>
            {bans.data.map((b, i) => (
              <View key={b.user_id}>
                {i > 0 ? <View style={styles.divider} /> : null}
                <View style={styles.row}>
                  <Avatar
                    name={b.nickname}
                    label={groupStrings.info.avatarLabel(b.nickname)}
                    uri={b.avatar_url ? avatarUrls?.[b.avatar_url] : null}
                    size={44}
                  />
                  <AppText variant="body" style={styles.fill}>
                    {b.nickname}
                  </AppText>
                  <AppButton
                    label={s.unban}
                    accessibilityLabel={s.unbanLabel(b.nickname)}
                    variant="secondary"
                    disabled={unban.isPending}
                    onPress={() => void doUnban(b.user_id)}
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: lightColors.background },
  content: { paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.lg },
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  group: { backgroundColor: lightColors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: lightColors.border, marginLeft: space.lg },
});
