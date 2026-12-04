import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText } from '@/components/ui';
import { chatBlockKeep, setChatSenderBlocked } from '@/src/features/chat';
import { useAvatarUrls } from '@/src/features/groups';
import { blockStrings as s, socialStrings, useMyBlocks, useUnblockUser } from '@/src/features/social';
import { lightColors, radius, space } from '@/src/lib/theme';

// 설정 → 차단 목록(모달, 깊이에 세지 않는다). 내가 차단한 사람과 [해제](SOC-R6).
// 해제하면 숨겼던 기록·하루 영상·댓글이 다시 보이고, 채팅의 접힌 메시지가 다시 펼쳐진다.
export default function BlockedListScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const query = useMyBlocks();
  const unblock = useUnblockUser({
    keep: chatBlockKeep,
    onChanged: (userId) => setChatSenderBlocked(qc, userId, false),
  });
  const [error, setError] = useState<string | null>(null);
  const avatarUrls = useAvatarUrls((query.data ?? []).map((b) => b.avatarUrl)).data;

  const doUnblock = async (userId: string) => {
    setError(null);
    try {
      await unblock.mutateAsync(userId);
    } catch {
      setError(s.unblockFailed);
    }
  };

  const header = (
    <View style={styles.header}>
      <AppText variant="title" accessibilityRole="header" style={styles.fill}>
        {s.listTitle}
      </AppText>
      <AppButton
        label={socialStrings.close}
        accessibilityLabel={s.listCloseLabel}
        variant="ghost"
        icon="close"
        onPress={() => router.back()}
      />
    </View>
  );

  let body;
  if (query.isPending) body = <LoadingView label={s.listLoading} />;
  else if (query.isError)
    body = (
      <MessageView
        title={s.listLoadFailed}
        actionLabel={s.retry}
        actionA11y={s.retryLabel}
        onAction={() => void query.refetch()}
      />
    );
  else if (query.data.length === 0) body = <MessageView title={s.listEmpty} />;
  else
    body = (
      <FlatList
        data={query.data}
        keyExtractor={(b) => b.userId}
        contentContainerStyle={styles.list}
        renderItem={({ item, index }) => {
          const name = item.nickname ?? s.unknownUser;
          const first = index === 0;
          const last = index === query.data.length - 1;
          return (
            <View style={[styles.row, first && styles.rowFirst, last && styles.rowLast]}>
              {!first ? <View style={styles.divider} /> : null}
              <View style={styles.rowInner}>
                <Avatar name={name} label={name} uri={item.avatarUrl ? avatarUrls?.[item.avatarUrl] : null} size={44} />
                <AppText variant="body" style={styles.fill}>
                  {name}
                </AppText>
                <AppButton
                  label={s.unblock}
                  accessibilityLabel={s.unblockLabel(name)}
                  variant="secondary"
                  disabled={unblock.isPending}
                  onPress={() => void doUnblock(item.userId)}
                />
              </View>
            </View>
          );
        }}
      />
    );

  return (
    <SafeAreaView style={styles.safe}>
      {header}
      {error ? (
        <AppText color={lightColors.danger} accessibilityRole="alert" style={styles.error}>
          {error}
        </AppText>
      ) : null}
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: lightColors.background },
  fill: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.screen,
    paddingVertical: space.lg,
  },
  error: { paddingHorizontal: space.screen, paddingBottom: space.md },
  list: { paddingHorizontal: space.screen, paddingBottom: space.xl },
  row: { backgroundColor: lightColors.surface },
  rowFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  rowLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  rowInner: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: lightColors.border, marginLeft: space.lg },
});
