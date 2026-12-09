import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { AppButton, AppText, ListRow, SwitchRow, useFontSize, useMaxFontScale } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import { challengeTabKeys } from '@/src/features/challenge-tab';
import { chatBlockKeep, chatStrings, setChatSenderBlocked, useChatMuted, useSetChatMuted } from '@/src/features/chat';
import {
  directErrorMessage,
  directKeys,
  directRoomTitle,
  directStrings,
  OpenDirectButton,
  roomNameInput,
  roomSettingsSections,
  useDirectRooms,
  useSetDirectRoomName,
} from '@/src/features/direct';
import {
  errorMessage,
  groupNameSchema,
  groupStrings,
  inviteLink,
  inviteShareMessage,
  isGroupGone,
  leaveConfirmBody,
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
import { cameraColors, control, lightColors, radius, shadow, space, typeScale } from '@/src/lib/theme';

// 그룹 정보(모달): 멤버 목록(GRP-R9), 초대 링크 공유·복사(GRP-R4, R5), 나가기(GRP-R10).
// 방장에게만 이름 변경·내보내기·방장 넘기기·그룹 삭제·내보낸 멤버(GRP-R12~R15, R20). 권한은 RPC가 다시 확인한다.
// 초대 코드는 create_invite RPC로만 만든다(ADR-0015). 누를 때마다 새 코드가 나온다.
// 채팅 알림 켜기·끄기(CHAT-R10): 채팅·활동 소식 푸시만 끈다. 챌린지 알림·쪽지는 끌 수 없다.
// 나 말고 다른 멤버를 길게 누르면 신고·차단 메뉴(SOC-R5, R6). 사용자 신고는 숨기지 않고 저장·운영자 알림만 한다.
// 모양(M6-T9): 설정 화면처럼 묶음마다 흰 면에 담는다. 나가기·그룹 삭제는 맨 아래 위험 묶음에 둔다.
// 멤버를 누르면 여는 메뉴(내보내기·방장 넘기기 고르기)는 아래 시트다(M6-T15, 신고·메뉴 시트와 같은 모양).
// 삭제 두 번 확인, 내보내기·방장 넘기기 확인, 나가기 확인은 그대로 Alert로 받는다.
// 그룹 멤버 행에는 "1대1 채팅"(GRP-R21): 열린 방이 있으면 그 방, 없으면 빈 1대1 방 화면. 열기만 해서는 방을 만들지 않는다.
// 1대1 방(kind = 'direct')은 내 방 이름, 채팅 알림 끄기, 나가기만 보인다(GRP-R22, roomSettingsSections).
// 제목은 내 방 이름, 없으면 상대 이름(GRP-R24). 내 방 이름은 나에게만 보이고, 상대가 나간 방에서는 바꿀 수 없다.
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
  const myId = session?.userId ?? null;
  const muted = useChatMuted(id, myId);
  const isDirect = group.data?.kind === 'direct';
  const direct = useDirectRooms(myId, isDirect ? [id] : []);
  const setMuted = useSetChatMuted(id);
  const setRoomName = useSetDirectRoomName(id);
  const [editingRoomName, setEditingRoomName] = useState(false);
  const [roomNameDraft, setRoomNameDraft] = useState('');
  const [roomNameError, setRoomNameError] = useState<string | null>(null);
  const inputFontSize = useFontSize(typeScale.body.size);
  const maxFontScale = useMaxFontScale();
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // 길게 누르기 신고·차단 메뉴를 연 멤버
  const [socialMenu, setSocialMenu] = useState<{ userId: string; name: string } | null>(null);
  // 방장이 눌러 관리 메뉴(아래 시트)를 연 멤버
  const [memberMenu, setMemberMenu] = useState<MemberTarget | null>(null);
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
    Alert.alert(s.leaveConfirmTitle, leaveConfirmBody(members.data ?? [], myId), [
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

  const groupName = group.data.name ?? '';
  const directInfo = direct.data?.[id];
  const title = directRoomTitle(group.data, directInfo);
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
  const show = roomSettingsSections(group.data.kind, isOwner);

  // 1대1 방으로 간다: 이 모달을 닫고 그 방(있으면) 또는 빈 1대1 방 화면(없으면)
  const openRoom = (roomId: string) => {
    router.dismiss();
    router.push({ pathname: '/group/[id]', params: { id: roomId, tab: 'chat' } });
  };
  const openEmpty = (otherId: string, name: string) => {
    router.dismiss();
    router.push({ pathname: '/direct/[userId]', params: { userId: otherId, name } });
  };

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

  const ds = directStrings;
  const submitRoomName = () => {
    const parsed = roomNameInput(roomNameDraft);
    if (!parsed.ok) {
      setRoomNameError(parsed.message);
      return;
    }
    setRoomNameError(null);
    setRoomName.mutate(parsed.name, {
      onSuccess: () => setEditingRoomName(false),
      onError: (e) => setRoomNameError(directErrorMessage(e)),
    });
  };

  const openMemberMenu = (userId: string, name: string) => setMemberMenu({ userId, name });

  // 확인 Alert와 서버 함수는 시트를 열 때 잡아 둔 멤버(target)만 쓴다(상태를 다시 읽지 않음)
  const confirmKick = (target: MemberTarget) =>
    Alert.alert(s.kickConfirmTitle(target.name), undefined, [
      { text: c.cancel, style: 'cancel' },
      {
        text: s.kick,
        style: 'destructive',
        onPress: () => {
          setMemberMenu(null);
          void run(() => kick.mutateAsync({ groupId: id, userId: target.userId }));
        },
      },
    ]);

  const confirmTransfer = (target: MemberTarget) =>
    Alert.alert(s.transferConfirmTitle(target.name), undefined, [
      { text: c.cancel, style: 'cancel' },
      {
        text: s.transfer,
        onPress: () => {
          setMemberMenu(null);
          void run(() => transfer.mutateAsync({ groupId: id, userId: target.userId }));
        },
      },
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
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <AppText variant="title" accessibilityRole="header" style={styles.fill}>
            {title}
          </AppText>
          <AppButton
            label={c.close}
            accessibilityLabel={s.closeLabel}
            variant="ghost"
            icon="close"
            onPress={() => router.back()}
          />
        </View>

        {show.members ? (
          <Section title={s.members(current.length)}>
            {current.map((m, i) => {
              const name = memberDisplayName(m);
              const other = m.user_id !== session?.userId;
              const manageable = isOwner && other;
              const owner = m.role === 'owner';
              const roleLabel = owner ? s.owner : s.memberRole;
              return (
                <View key={m.user_id}>
                  {i > 0 ? <View style={styles.divider} /> : null}
                  <Pressable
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
                    style={({ pressed }) => [styles.memberRow, pressed && styles.pressed]}
                  >
                    <Avatar
                      name={name}
                      label={s.avatarLabel(name)}
                      uri={m.avatar_url ? avatarUrls?.[m.avatar_url] : null}
                      size={44}
                    />
                    <AppText variant="body" style={styles.fill}>
                      {name}
                    </AppText>
                    <View style={[styles.roleChip, owner && styles.ownerChip]}>
                      <AppText variant="caption" color={owner ? lightColors.text : lightColors.textMuted}>
                        {roleLabel}
                      </AppText>
                    </View>
                    {manageable ? <Icon name="more" color={lightColors.textMuted} /> : null}
                  </Pressable>
                  {other ? (
                    <View style={styles.directRow}>
                      <OpenDirectButton
                        otherId={m.user_id}
                        name={name}
                        onOpenRoom={openRoom}
                        onOpenEmpty={(otherId) => openEmpty(otherId, name)}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Section>
        ) : null}

        {show.roomName && directInfo && !directInfo.closed ? (
          <Section>
            {editingRoomName ? (
              <View style={styles.padded}>
                <TextInput
                  maxFontSizeMultiplier={maxFontScale}
                  value={roomNameDraft}
                  onChangeText={setRoomNameDraft}
                  accessibilityLabel={ds.roomName}
                  accessibilityHint={ds.roomNameHint}
                  maxLength={40}
                  autoCorrect={false}
                  editable={!setRoomName.isPending}
                  style={[styles.input, { fontSize: inputFontSize }]}
                />
                <AppText variant="caption" color={lightColors.textMuted}>
                  {ds.roomNameHint}
                </AppText>
                <AppButton
                  label={setRoomName.isPending ? ds.roomNameSaving : ds.roomNameSave}
                  accessibilityLabel={ds.roomNameSaveLabel}
                  disabled={setRoomName.isPending}
                  onPress={submitRoomName}
                />
                {roomNameError ? (
                  <AppText color={lightColors.danger} accessibilityRole="alert">
                    {roomNameError}
                  </AppText>
                ) : null}
              </View>
            ) : (
              <ListRow
                title={ds.roomName}
                subtitle={directInfo.myName ?? ds.roomNameHint}
                accessibilityLabel={ds.roomNameLabel}
                trailing={<Icon name="forward" color={lightColors.textMuted} />}
                onPress={() => {
                  setRoomNameDraft(directInfo.myName ?? '');
                  setRoomNameError(null);
                  setEditingRoomName(true);
                }}
              />
            )}
          </Section>
        ) : null}

        <Section>
          <SwitchRow
            label={chatStrings.muteTitle}
            hint={chatStrings.muteHint}
            accessibilityLabel={chatStrings.muteTitle}
            value={!(muted.data ?? false)}
            disabled={muted.data === undefined || setMuted.isPending}
            onValueChange={(on) =>
              setMuted.mutate(!on, {
                // 그룹 탭 목록의 "알림 꺼짐"(CHAT-R17)도 바로 맞춘다
                onSuccess: () => void queryClient.invalidateQueries({ queryKey: directKeys.muted }),
              })
            }
            style={styles.switchRow}
          />
          {setMuted.isError ? (
            <AppText color={lightColors.danger} accessibilityRole="alert" style={styles.inlineError}>
              {chatStrings.muteFailed}
            </AppText>
          ) : null}
        </Section>

        {show.invite ? (
          <Section title={s.invite}>
            <View style={styles.padded}>
              <AppButton
                label={createInvite.isPending ? s.inviting : s.kakao}
                accessibilityLabel={s.kakaoLabel}
                icon="send"
                disabled={createInvite.isPending}
                onPress={() => void shareKakao(groupName)}
              />
              <AppButton
                label={s.share}
                accessibilityLabel={s.shareLabel}
                variant="secondary"
                disabled={createInvite.isPending}
                onPress={() => void share(groupName)}
              />
              <AppButton
                label={s.copy}
                accessibilityLabel={s.copyLabel}
                variant="secondary"
                disabled={createInvite.isPending}
                onPress={() => void copy()}
              />
              {code !== null ? (
                <AppText variant="caption" color={lightColors.textMuted}>
                  {s.inviteReady}
                </AppText>
              ) : null}
              {notice ? (
                <AppText color={lightColors.success} accessibilityRole="alert" accessibilityLiveRegion="polite">
                  {notice}
                </AppText>
              ) : null}
              {error ? (
                <AppText color={lightColors.danger} accessibilityRole="alert">
                  {error}
                </AppText>
              ) : null}
            </View>
          </Section>
        ) : null}

        {show.manage ? (
          <Section title={s.manage}>
            {renaming ? (
              <View style={styles.padded}>
                <TextInput
                  maxFontSizeMultiplier={maxFontScale}
                  value={newName}
                  onChangeText={setNewName}
                  accessibilityLabel={groupStrings.create.nameLabel}
                  accessibilityHint={groupStrings.create.nameHint}
                  maxLength={40}
                  autoCorrect={false}
                  editable={!rename.isPending}
                  style={[styles.input, { fontSize: inputFontSize }]}
                />
                <AppButton
                  label={rename.isPending ? s.renameSaving : s.renameSave}
                  accessibilityLabel={s.renameSaveLabel}
                  disabled={rename.isPending}
                  onPress={submitRename}
                />
              </View>
            ) : (
              <ListRow
                title={s.rename}
                accessibilityLabel={s.renameLabel}
                trailing={<Icon name="forward" color={lightColors.textMuted} />}
                onPress={() => {
                  setNewName(groupName);
                  setRenaming(true);
                }}
              />
            )}
            <View style={styles.divider} />
            <ListRow
              title={s.bans}
              accessibilityLabel={s.bansLabel}
              trailing={<Icon name="forward" color={lightColors.textMuted} />}
              onPress={() => router.push({ pathname: '/group-bans/[id]', params: { id } })}
            />
          </Section>
        ) : null}

        <View style={styles.dangerGroup}>
          <AppButton
            label={leave.isPending ? s.leaving : s.leave}
            accessibilityLabel={s.leaveLabel}
            variant="secondary"
            textColor={lightColors.danger}
            disabled={leave.isPending}
            onPress={confirmLeave}
          />
          {/* 초대 묶음이 없는 1대1 방은 오류 문구를 여기 보인다 */}
          {!show.invite && error ? (
            <AppText color={lightColors.danger} accessibilityRole="alert">
              {error}
            </AppText>
          ) : null}
          {show.deleteRoom ? (
            <AppButton
              label={del.isPending ? s.deleting : s.deleteGroup}
              accessibilityLabel={s.deleteGroupLabel}
              variant="ghost"
              icon="trash"
              textColor={lightColors.danger}
              disabled={del.isPending}
              onPress={confirmDelete}
            />
          ) : null}
        </View>
      </ScrollView>
      {memberMenu ? (
        <MemberMenuSheet
          name={memberMenu.name}
          onKick={() => confirmKick(memberMenu)}
          onTransfer={() => confirmTransfer(memberMenu)}
          onClose={() => setMemberMenu(null)}
        />
      ) : null}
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

type MemberTarget = { userId: string; name: string };

/**
 * 방장이 멤버를 눌렀을 때 아래에서 올라오는 메뉴: [내보내기]·[방장 넘기기]·[취소].
 * 고르기만 하고 서버 함수는 부르지 않는다. 고른 뒤 확인 Alert가 한 번 더 묻는다(GRP-R12, R13).
 * 모양은 신고·메뉴 시트(`ContentActionsSheet`)와 같다: 어둠막, 손잡이, 큰 글씨에서 넘치면 안쪽 스크롤.
 */
function MemberMenuSheet({
  name,
  onKick,
  onTransfer,
  onClose,
}: {
  name: string;
  onKick: () => void;
  onTransfer: () => void;
  onClose: () => void;
}) {
  const s = groupStrings.info;
  const c = groupStrings.common;
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} accessibilityElementsHidden importantForAccessibility="no" />
          <ScrollView contentContainerStyle={styles.sheetBody}>
            <AppText variant="heading" accessibilityRole="header">
              {name}
            </AppText>
            <View style={styles.sheetActions}>
              <AppButton
                label={s.kick}
                accessibilityLabel={s.kick}
                variant="secondary"
                textColor={lightColors.danger}
                onPress={onKick}
              />
              <AppButton label={s.transfer} accessibilityLabel={s.transfer} variant="secondary" onPress={onTransfer} />
              <AppButton label={c.cancel} accessibilityLabel={c.cancel} variant="ghost" onPress={onClose} />
            </View>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

/** 한 묶음: 작은 제목(있으면)과 흰 면(설정 화면과 같은 모양). */
function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <AppText variant="caption" color={lightColors.textMuted} accessibilityRole="header" style={styles.sectionTitle}>
          {title}
        </AppText>
      ) : null}
      <View style={styles.group}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: lightColors.background },
  content: { paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.xl },
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  section: { gap: space.sm },
  sectionTitle: { paddingHorizontal: space.xs },
  group: { backgroundColor: lightColors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  memberRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  pressed: { backgroundColor: lightColors.surfaceMuted },
  roleChip: {
    paddingHorizontal: space.sm,
    paddingVertical: space.xs / 2,
    borderRadius: radius.pill,
    backgroundColor: lightColors.surfaceMuted,
  },
  ownerChip: { backgroundColor: lightColors.accentSoft },
  switchRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  inlineError: { paddingHorizontal: space.lg, paddingBottom: space.md },
  padded: { gap: space.sm, padding: space.lg },
  input: {
    minHeight: control.buttonHeight,
    borderWidth: 1,
    borderColor: lightColors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    color: lightColors.text,
    backgroundColor: lightColors.surface,
  },
  directRow: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: lightColors.border, marginLeft: space.lg },
  dangerGroup: { gap: space.sm },
  // 멤버 메뉴 시트(신고·메뉴 시트와 같은 모양)
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: cameraColors.scrim },
  sheet: {
    maxHeight: '90%',
    paddingHorizontal: space.screen,
    paddingTop: space.sm,
    paddingBottom: space.lg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: lightColors.surface,
    ...shadow.raised,
  },
  // 위쪽 손잡이(장식)
  sheetHandle: {
    alignSelf: 'center',
    width: space.xxxl - space.sm,
    height: space.xs,
    borderRadius: radius.pill,
    backgroundColor: lightColors.border,
    marginBottom: space.xs,
  },
  sheetBody: { gap: space.md },
  sheetActions: { gap: space.sm },
});
