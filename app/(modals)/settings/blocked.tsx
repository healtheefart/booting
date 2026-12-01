import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
import { chatBlockKeep, setChatSenderBlocked } from '@/src/features/chat';
import { useAvatarUrls } from '@/src/features/groups';
import { blockStrings as s, socialStrings, useMyBlocks, useUnblockUser } from '@/src/features/social';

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
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 24 }}>
      <AppText size={24} weight="bold" accessibilityRole="header">
        {s.listTitle}
      </AppText>
      <AppButton
        label={socialStrings.close}
        accessibilityLabel={s.closeLabel}
        background={colors.bg}
        textColor={colors.primary}
        borderColor={colors.border}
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
        contentContainerStyle={{ paddingHorizontal: 24, gap: 12 }}
        renderItem={({ item }) => {
          const name = item.nickname ?? s.unknownUser;
          return (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
              <Avatar name={name} label={name} uri={item.avatarUrl ? avatarUrls?.[item.avatarUrl] : null} size={40} />
              <AppText style={{ flex: 1 }}>{name}</AppText>
              <AppButton
                label={s.unblock}
                accessibilityLabel={s.unblockLabel(name)}
                background={colors.bg}
                textColor={colors.primary}
                borderColor={colors.border}
                disabled={unblock.isPending}
                onPress={() => void doUnblock(item.userId)}
              />
            </View>
          );
        }}
      />
    );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      {error ? (
        <AppText color={colors.error} accessibilityRole="alert" style={{ paddingHorizontal: 24 }}>
          {error}
        </AppText>
      ) : null}
      {body}
    </SafeAreaView>
  );
}
