import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { Avatar } from '@/components/avatar';
import { AppButton, AppText, colors } from '@/components/ui';
import {
  errorMessage,
  groupStrings,
  isGroupGone,
  RpcError,
  useAvatarUrls,
  useGroupBans,
  useUnbanMember,
} from '@/src/features/groups';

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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <AppText size={24} weight="bold" accessibilityRole="header" style={{ flex: 1 }}>
            {s.title}
          </AppText>
          <AppButton
            label={c.close}
            accessibilityLabel={s.closeLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.border}
            onPress={() => router.back()}
          />
        </View>
        {bans.data.length === 0 ? <AppText color={colors.muted}>{s.empty}</AppText> : null}
        {bans.data.map((b) => (
          <View key={b.user_id} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar
              name={b.nickname}
              label={groupStrings.info.avatarLabel(b.nickname)}
              uri={b.avatar_url ? avatarUrls?.[b.avatar_url] : null}
              size={44}
            />
            <AppText size={18} style={{ flex: 1 }}>
              {b.nickname}
            </AppText>
            <AppButton
              label={s.unban}
              accessibilityLabel={s.unbanLabel(b.nickname)}
              background={colors.bg}
              textColor={colors.primary}
              borderColor={colors.primary}
              disabled={unban.isPending}
              onPress={() => void doUnban(b.user_id)}
            />
          </View>
        ))}
        {error ? (
          <AppText color={colors.error} accessibilityRole="alert">
            {error}
          </AppText>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
