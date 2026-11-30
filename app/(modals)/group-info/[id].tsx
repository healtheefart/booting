import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { Avatar } from '@/components/avatar';
import { AppButton, AppText, colors, useFontSize, useMaxFontScale } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import { challengeTabKeys } from '@/src/features/challenge-tab';
import { chatBlockKeep, chatStrings, setChatSenderBlocked, useChatMuted, useSetChatMuted } from '@/src/features/chat';
import {
  errorMessage,
  groupNameSchema,
  groupStrings,
  inviteLink,
  inviteShareMessage,
  isGroupGone,
  memberDisplayName,
  shareInviteViaKakao,
  useAvatarUrls,
  useCreateInvite,
  useDeleteGroup,
  useGroup,
  useGroupMembers,
  useKickMember,
  useLeaveGroup,
  useRenameGroup,
  useTransferOwner,
} from '@/src/features/groups';
import { ContentActionsSheet, reportStrings } from '@/src/features/social';

// 그룹 정보(모달): 멤버 목록(GRP-R9), 초대 링크 공유·복사(GRP-R4, R5), 나가기(GRP-R10).
// 방장에게만 이름 변경·내보내기·방장 넘기기·그룹 삭제·내보낸 멤버(GRP-R12~R15, R20). 권한은 RPC가 다시 확인한다.
// 초대 코드는 create_invite RPC로만 만든다(ADR-0015). 누를 때마다 새 코드가 나온다.
// 채팅 알림 켜기·끄기(CHAT-R10): 채팅·활동 소식 푸시만 끈다. 챙겨주기·찌르기는 끌 수 없다.
// 나 말고 다른 멤버를 길게 누르면 신고·차단 메뉴(SOC-R5, R6). 사용자 신고는 숨기지 않고 저장·운영자 알림만 한다.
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
  const rename = useRenameGroup();
  const kick = useKickMember();
  const transfer = useTransferOwner();
  const del = useDeleteGroup();
  const { session } = useSession();
  const muted = useChatMuted(id, session?.userId ?? null);
  const setMuted = useSetChatMuted(id);
  const inputFontSize = useFontSize(18);
  const maxFontScale = useMaxFontScale();
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // 길게 누르기 신고·차단 메뉴를 연 멤버
  const [socialMenu, setSocialMenu] = useState<{ userId: string; name: string } | null>(null);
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
  // 지워졌거나 나간 그룹: 다시 시도 대신 닫기만 준다(GRP-R14)
  if (group.data === null || isGroupGone(group.error, group.data)) {
    return (
      <MessageView
        title={groupStrings.home.deleted}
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

  // 카카오톡으로 보낸다. 카카오 키가 없거나 보내지 못하면 시스템 공유로 대신한다(GRP-R5).
  const shareKakao = async (groupName: string) => {
    const made = await makeInvite();
    if (made === null) return;
    try {
      if (await shareInviteViaKakao(groupName, inviteLink(made))) return;
    } catch (e) {
      // 카카오톡 공유 실패: 오류 종류만 남기고(링크·그룹 이름 없이) 시스템 공유로 이어간다
      console.warn('kakao share failed', e instanceof Error ? e.name : typeof e);
    }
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
  const isOwner = current.some((m) => m.role === 'owner' && m.user_id === session?.userId);

  // 관리 동작은 실패하면 not_owner 같은 문구를 보여 준다.
  const run = async (action: () => Promise<unknown>, after?: () => void) => {
    setError(null);
    setNotice(null);
    try {
      await action();
      after?.();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const submitRename = () => {
    const parsed = groupNameSchema.safeParse(newName);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? '');
      return;
    }
    void run(
      () => rename.mutateAsync({ groupId: id, name: parsed.data }),
      () => setRenaming(false),
    );
  };

  const openMemberMenu = (userId: string, name: string) =>
    Alert.alert(name, undefined, [
      {
        text: s.kick,
        style: 'destructive',
        onPress: () =>
          Alert.alert(s.kickConfirmTitle(name), undefined, [
            { text: c.cancel, style: 'cancel' },
            {
              text: s.kick,
              style: 'destructive',
              onPress: () => void run(() => kick.mutateAsync({ groupId: id, userId })),
            },
          ]),
      },
      {
        text: s.transfer,
        onPress: () =>
          Alert.alert(s.transferConfirmTitle(name), undefined, [
            { text: c.cancel, style: 'cancel' },
            { text: s.transfer, onPress: () => void run(() => transfer.mutateAsync({ groupId: id, userId })) },
          ]),
      },
      { text: c.cancel, style: 'cancel' },
    ]);

  // 두 번 확인한 뒤에야 지운다(GRP-R14)
  const confirmDelete = () =>
    Alert.alert(s.deleteConfirmTitle, undefined, [
      { text: c.cancel, style: 'cancel' },
      {
        text: s.deleteConfirm,
        style: 'destructive',
        onPress: () =>
          Alert.alert(s.deleteConfirmAgainTitle, undefined, [
            { text: c.cancel, style: 'cancel' },
            {
              text: s.deleteConfirm,
              style: 'destructive',
              onPress: () =>
                void run(
                  () => del.mutateAsync(id),
                  () => {
                    void queryClient.invalidateQueries({ queryKey: challengeTabKeys.all });
                    router.dismissAll();
                    router.replace('/groups');
                  },
                ),
            },
          ]),
      },
    ]);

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
            const other = m.user_id !== session?.userId;
            const manageable = isOwner && other;
            const roleLabel = m.role === 'owner' ? s.owner : s.memberRole;
            return (
              <Pressable
                key={m.user_id}
                accessible
                accessibilityRole={manageable ? 'button' : undefined}
                accessibilityLabel={manageable ? s.memberMenuLabel(name) : `${name}, ${roleLabel}`}
                accessibilityHint={manageable ? s.memberMenuHint : undefined}
                {...(other
                  ? {
                      accessibilityActions: [{ name: 'menu', label: reportStrings.menuAction }],
                      onAccessibilityAction: () => setSocialMenu({ userId: m.user_id, name }),
                    }
                  : {})}
                disabled={!manageable && !other}
                onPress={manageable ? () => openMemberMenu(m.user_id, name) : undefined}
                onLongPress={other ? () => setSocialMenu({ userId: m.user_id, name }) : undefined}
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
                  {roleLabel}
                </AppText>
              </Pressable>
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
            label={createInvite.isPending ? s.inviting : s.kakao}
            accessibilityLabel={s.kakaoLabel}
            disabled={createInvite.isPending}
            onPress={() => void shareKakao(groupName)}
          />
          <AppButton
            label={s.share}
            accessibilityLabel={s.shareLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.primary}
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

        {isOwner ? (
          <View style={{ gap: 12 }}>
            <AppText size={18} weight="bold">
              {s.manage}
            </AppText>
            {renaming ? (
              <View style={{ gap: 8 }}>
                <TextInput
                  maxFontSizeMultiplier={maxFontScale}
                  value={newName}
                  onChangeText={setNewName}
                  accessibilityLabel={groupStrings.create.nameLabel}
                  accessibilityHint={groupStrings.create.nameHint}
                  maxLength={40}
                  autoCorrect={false}
                  editable={!rename.isPending}
                  style={{
                    minHeight: 56,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 12,
                    paddingHorizontal: 16,
                    fontSize: inputFontSize,
                    color: colors.text,
                  }}
                />
                <AppButton
                  label={rename.isPending ? s.renameSaving : s.renameSave}
                  accessibilityLabel={s.renameSaveLabel}
                  disabled={rename.isPending}
                  onPress={submitRename}
                />
              </View>
            ) : (
              <AppButton
                label={s.rename}
                accessibilityLabel={s.renameLabel}
                background={colors.bg}
                textColor={colors.primary}
                borderColor={colors.primary}
                onPress={() => {
                  setNewName(groupName);
                  setRenaming(true);
                }}
              />
            )}
            <AppButton
              label={s.bans}
              accessibilityLabel={s.bansLabel}
              background={colors.bg}
              textColor={colors.primary}
              borderColor={colors.primary}
              onPress={() => router.push({ pathname: '/group-bans/[id]', params: { id } })}
            />
            <AppButton
              label={del.isPending ? s.deleting : s.deleteGroup}
              accessibilityLabel={s.deleteGroupLabel}
              background={colors.bg}
              textColor={colors.error}
              borderColor={colors.error}
              disabled={del.isPending}
              onPress={confirmDelete}
            />
          </View>
        ) : null}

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
      {socialMenu ? (
        <ContentActionsSheet
          userId={socialMenu.userId}
          name={socialMenu.name}
          report={{ type: 'user', id: socialMenu.userId }}
          visible
          keep={chatBlockKeep}
          onBlocked={(userId) => setChatSenderBlocked(queryClient, userId, true)}
          onClose={() => setSocialMenu(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}
