import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, Share, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { Avatar } from '@/components/avatar';
import { AppButton, AppText, colors } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import { challengeTabKeys } from '@/src/features/challenge-tab';
import { chatStrings, useChatMuted, useSetChatMuted } from '@/src/features/chat';
import {
  errorMessage,
  groupStrings,
  inviteLink,
  inviteShareMessage,
  memberDisplayName,
  useAvatarUrls,
  useCreateInvite,
  useGroup,
  useGroupMembers,
  useLeaveGroup,
} from '@/src/features/groups';

// 그룹 정보(모달): 멤버 목록(GRP-R9), 초대 링크 공유·복사(GRP-R4, R5), 나가기(GRP-R10).
// 초대 코드는 create_invite RPC로만 만든다(ADR-0015). 누를 때마다 새 코드가 나온다.
// 채팅 알림 켜기·끄기(CHAT-R10): 채팅·활동 소식 푸시만 끈다. 챙겨주기·찌르기는 끌 수 없다.
export default function GroupInfoScreen() {
  const s = groupStrings.info;
  const c = groupStrings.common;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const group = useGroup(id);
  const members = useGroupMembers(id);
  const avatarUrls = useAvatarUrls((members.data ?? []).map((m) => m.avatar_url)).data;
  const createInvite = useCreateInvite();
  const leave = useLeaveGroup();
  const { session } = useSession();
  const muted = useChatMuted(id, session?.userId ?? null);
  const setMuted = useSetChatMuted(id);
  const [code, setCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const makeInvite = async (): Promise<string | null> => {
    setError(null);
    setNotice(null);
    try {
      const made = await createInvite.mutateAsync(id);
      setCode(made);
      return made;
    } catch (e) {
      setError(errorMessage(e));
      return null;
    }
  };

  const doLeave = async () => {
    setError(null);
    try {
      await leave.mutateAsync(id);
      // 나간 그룹의 챌린지가 챌린지 탭에 남지 않게 다시 읽는다(GRP-R10, CTAB-R2). 기능끼리는 서로 모르므로 화면에서 잇는다.
      void queryClient.invalidateQueries({ queryKey: challengeTabKeys.all });
      // 나간 그룹 화면들을 닫고 그룹 목록으로 돌아간다(GRP-R10)
      router.dismissAll();
      router.replace('/groups');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const confirmLeave = () =>
    Alert.alert(s.leaveConfirmTitle, s.leaveConfirmBody, [
      { text: c.cancel, style: 'cancel' },
      { text: s.leaveConfirm, style: 'destructive', onPress: () => void doLeave() },
    ]);

  if (group.isPending || members.isPending) return <LoadingView label={c.loading} />;
  // 지워졌거나 나간 그룹: 다시 시도 대신 닫기만 준다
  if (group.data === null) {
    return (
      <MessageView
        title={groupStrings.home.gone}
        body={groupStrings.home.goneBody}
        actionLabel={c.close}
        actionA11y={s.closeLabel}
        onAction={() => router.back()}
      />
    );
  }
  if (group.isError || members.isError) {
    return (
      <MessageView
        title={c.loadFailed}
        actionLabel={c.retry}
        actionA11y={c.retryLabel}
        onAction={() => {
          void group.refetch();
          void members.refetch();
        }}
      />
    );
  }

  const groupName = group.data.name;
  const share = async (groupName: string) => {
    const made = await makeInvite();
    if (made === null) return;
    try {
      await Share.share({ message: inviteShareMessage(groupName, made) });
    } catch {
      setError(s.shareFailed);
    }
  };

  const copy = async () => {
    const made = await makeInvite();
    if (made === null) return;
    try {
      await Clipboard.setStringAsync(inviteLink(made));
      setNotice(s.copied);
    } catch {
      setError(s.copyFailed);
    }
  };

  const current = members.data.filter((m) => m.left_at === null);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <AppText size={24} weight="bold" accessibilityRole="header" style={{ flex: 1 }}>
            {group.data.name}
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

        <View style={{ gap: 12 }}>
          <AppText size={18} weight="bold">
            {s.members(current.length)}
          </AppText>
          {current.map((m) => {
            const name = memberDisplayName(m);
            return (
              <View
                key={m.user_id}
                accessible
                accessibilityLabel={`${name}, ${m.role === 'owner' ? s.owner : s.memberRole}`}
                style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}
              >
                <Avatar
                  name={name}
                  label={s.avatarLabel(name)}
                  uri={m.avatar_url ? avatarUrls?.[m.avatar_url] : null}
                  size={44}
                />
                <AppText size={18} style={{ flex: 1 }}>
                  {name}
                </AppText>
                <AppText size={14} color={colors.muted}>
                  {m.role === 'owner' ? s.owner : s.memberRole}
                </AppText>
              </View>
            );
          })}
        </View>

        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56 }}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <AppText size={18} weight="bold">
                {chatStrings.muteTitle}
              </AppText>
              <AppText size={14} color={colors.muted}>
                {chatStrings.muteHint}
              </AppText>
            </View>
            <Switch
              accessibilityLabel={chatStrings.muteTitle}
              value={!(muted.data ?? false)}
              disabled={muted.data === undefined || setMuted.isPending}
              onValueChange={(on) => setMuted.mutate(!on)}
            />
          </View>
          {setMuted.isError ? (
            <AppText color={colors.error} accessibilityRole="alert">
              {chatStrings.muteFailed}
            </AppText>
          ) : null}
        </View>

        <View style={{ gap: 12 }}>
          <AppText size={18} weight="bold">
            {s.invite}
          </AppText>
          <AppButton
            label={createInvite.isPending ? s.inviting : s.share}
            accessibilityLabel={s.shareLabel}
            disabled={createInvite.isPending}
            onPress={() => void share(groupName)}
          />
          <AppButton
            label={s.copy}
            accessibilityLabel={s.copyLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.primary}
            disabled={createInvite.isPending}
            onPress={() => void copy()}
          />
          {code !== null ? (
            <AppText size={14} color={colors.muted}>
              {s.inviteReady}
            </AppText>
          ) : null}
          {notice ? (
            <AppText accessibilityRole="alert" accessibilityLiveRegion="polite">
              {notice}
            </AppText>
          ) : null}
          {error ? (
            <AppText color={colors.error} accessibilityRole="alert">
              {error}
            </AppText>
          ) : null}
        </View>

        <AppButton
          label={leave.isPending ? s.leaving : s.leave}
          accessibilityLabel={s.leaveLabel}
          background={colors.bg}
          textColor={colors.error}
          borderColor={colors.error}
          disabled={leave.isPending}
          onPress={confirmLeave}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
