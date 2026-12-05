import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '@/components/back-button';
import { Avatar } from '@/components/avatar';
import { FillBar } from '@/components/fill-bar';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, useFontSize, useMaxFontScale } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import {
  challengeStrings,
  detailActions,
  IconTitle,
  errorMessage,
  goalSummary,
  monthDay,
  normalizeCustomTitle,
  typeNames,
  useCanManageChallenge,
  useChallengeDetail,
  useJoinChallenge,
  useLeaveChallenge,
  useSetCustomTitle,
  type ChallengeDetail,
  type ParticipantView,
} from '@/src/features/challenges';
import { useRefreshOnActive } from '@/src/features/challenge-tab';
import { chatStrings, openReplyToRecord } from '@/src/features/chat';
import { useAvatarUrls } from '@/src/features/groups';
import {
  NudgeButton,
  ReactionBar,
  nudgeButtonState,
  nudgeCooldownWakeAt,
  nudgeFailureMessage,
  useNudgeTargets,
  useSendNudge,
  type NudgeButtonState,
} from '@/src/features/social';
import {
  formatWhen,
  pendingJobRows,
  recordStrings,
  useUploadJobActions,
  useUploadJobs,
  type PendingJobRow,
} from '@/src/features/records';
import { rankingStrings, statsLines } from '@/src/features/ranking';
import { MemberDayList } from '@/src/features/reel';
import { control, lightColors, radius, shadow, space, touch, typeScale } from '@/src/lib/theme';
import { nextWakeAt, useRerenderAt } from '@/src/lib/wake';

// 챌린지 상세(CHL-R6~R9, R13, R16, R17, REC-R7): 참여·참여 취소, 내 제목, 참여자 진행률,
// 멤버별 "오늘" 카드(하루 영상, Task 17), 기록하기 버튼, 챌린지 하루 목록(REEL-R14, 머리말 아래로 한 목록으로 스크롤). 기록 버튼은 서버 기록에 올리는 중인 기록을 더해서 판정한다.
// 아직 올라가지 않은 내 기록은 "올리는 중"·멈춤("다시 시도/삭제")·거부(이유와 "삭제")로 보여 준다(REC-R6, REC-R14).
// 기록 제한이 풀리거나 하루가 바뀌는 시각에 한 번 다시 그리고(폴링 없음), 앱이 앞으로 오면 다시 읽는다.
// 참여 중이고 기간 안이면 다른 참여자 행에 찌르기 버튼(SOC-R3, R10). 1시간 제한이 풀리는 시각에도 다시 그린다.
export default function ChallengeDetailScreen() {
  const s = challengeStrings.detail;
  const c = challengeStrings.common;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  const userId = session?.userId ?? null;
  const query = useChallengeDetail(id, userId);
  const canManage = useCanManageChallenge(id, userId);
  const jobs = useUploadJobs(userId, id);
  const jobActions = useUploadJobActions();
  const join = useJoinChallenge();
  const leave = useLeaveChallenge();
  const saveTitle = useSetCustomTitle();
  const [editing, setEditing] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const avatarUrls = useAvatarUrls((query.data?.participants ?? []).map((p) => p.avatarPath)).data;
  useRefreshOnActive(query.refetch);
  // 훅은 아래 이른 return보다 먼저 부른다. 기록 제한이 풀리는 시각이나 다음 하루 경계에 버튼을 다시 판정한다.
  const now = new Date();
  const actions = query.data ? detailActions(query.data, jobs, now) : null;
  const canNudge = !!query.data?.joined && actions?.phase === 'ongoing';
  const nudgeTargets = useNudgeTargets(id, canNudge);
  const sendNudge = useSendNudge(id);
  // 찌르기 제한 문구('N분 뒤에…')는 분이 바뀔 때마다, 마지막 1분이면 풀리는 시각에 다시 그린다(#104)
  const cooldowns = Object.values(nudgeTargets.data ?? {}).map((t) => nudgeCooldownWakeAt(t.cooldown_until, now));
  useRerenderAt(actions ? nextWakeAt(now, [actions.record?.until, ...cooldowns]) : null);

  if (query.isPending && userId !== null) return <LoadingView label={c.loading} />;
  if (query.isError) {
    return (
      <MessageView
        title={c.loadFailed}
        actionLabel={c.retry}
        actionA11y={c.retryLabel}
        onAction={() => void query.refetch()}
      />
    );
  }
  const detail = query.data ?? null;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (detail === null) {
    return (
      <SafeAreaView style={styles.screen}>
        <MessageView
          title={c.notFound}
          body={c.notFoundBody}
          actionLabel={c.back}
          actionA11y={c.backLabel}
          onAction={goBack}
        />
      </SafeAreaView>
    );
  }

  if (actions === null) return null;
  const pendingRows = pendingJobRows(jobs, now);
  const me = detail.participants.find((p) => p.isMe);
  const myStats = me ? statsLines(detail.type, me) : null;
  const run = async (op: () => Promise<unknown>) => {
    setError(null);
    try {
      await op();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  // 대기열 다시 시도·삭제가 실패하면(예: 막 올리기 시작한 기록) 다시 해 달라고 알린다.
  const runJob = async (op: () => Promise<void>) => {
    setError(null);
    try {
      await op();
    } catch {
      setError(recordStrings.upload.actionFailed);
    }
  };

  const nudgeFor = (userId: string): NudgeButtonState | null => {
    const target = canNudge ? nudgeTargets.data?.[userId] : undefined;
    return target ? nudgeButtonState(target, detail.type, now) : null;
  };
  const nudge = (userId: string) => {
    setError(null);
    sendNudge.mutate(userId, { onError: (e) => setError(nudgeFailureMessage(e)) });
  };

  const confirmLeave = () =>
    Alert.alert(s.leaveConfirmTitle, s.leaveConfirmBody, [
      { text: s.leaveConfirmNo, style: 'cancel' },
      { text: s.leaveConfirmYes, style: 'destructive', onPress: () => void run(() => leave.mutateAsync(detail.id)) },
    ]);

  const submitTitle = async () => {
    const parsed = normalizeCustomTitle(titleInput);
    if (!parsed.ok) {
      setError(s.myTitleTooLong);
      return;
    }
    setError(null);
    try {
      await saveTitle.mutateAsync({ challengeId: detail.id, title: parsed.title });
      setEditing(false);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const recordNote = (() => {
    const r = actions.record;
    if (r === null || r.reason === null) return null;
    if (r.reason === 'upcoming') return s.recordUpcoming(monthDay(r.startDate));
    return r.until ? s.recordLimit(formatWhen(r.until, now)) : null;
  })();

  return (
    <SafeAreaView style={styles.screen}>
      <MemberDayList
        // 하루가 바뀌면(오늘이 달라지면) 목록 날짜도 새 오늘로 맞춘다.
        key={detail.today}
        scope={{ groupId: detail.groupId, challengeId: detail.id }}
        today={detail.today}
        minDay={detail.startDate}
        onOpenReel={(t) =>
          router.push({
            pathname: '/challenge/[id]/reel/[userId]/[day]',
            params: { id: t.challengeId, userId: t.userId, day: t.day, start: t.recordId },
          })
        }
        renderReactions={(recordId) =>
          userId ? <ReactionBar target={{ type: 'record', recordId }} me={userId} /> : null
        }
        renderReply={(recordId) => (
          <AppButton
            label={chatStrings.replyRecord}
            accessibilityLabel={chatStrings.replyRecordLabel}
            variant="secondary"
            onPress={() => openReplyToRecord(router, detail.groupId, recordId)}
          />
        )}
        header={
          <View style={styles.content}>
            <View style={styles.row}>
              <BackButton accessibilityLabel={c.backLabel} onPress={goBack} />
            </View>

            <View style={styles.headerText}>
              <AppText variant="title" accessibilityRole="header">
                <IconTitle icon={detail.icon} title={detail.myTitle} />
              </AppText>
              {detail.customTitle !== null ? (
                <AppText variant="caption" color={lightColors.textMuted}>
                  {s.defaultTitle(detail.title)}
                </AppText>
              ) : null}
              <AppText variant="body" color={lightColors.textMuted}>
                {s.typeAndGoal(typeNames[detail.type], goalSummary(detail))}
              </AppText>
              <AppText variant="body" color={lightColors.textMuted}>
                {s.period(monthDay(detail.startDate), monthDay(detail.endDate))}
              </AppText>
              {actions.phase === 'upcoming' ? (
                <AppText variant="label" color={lightColors.accent}>
                  {s.upcoming(monthDay(detail.startDate))}
                </AppText>
              ) : null}
              {actions.phase === 'ended' ? (
                <AppText variant="label" color={lightColors.textMuted}>
                  {s.ended}
                </AppText>
              ) : null}
            </View>

            {error ? (
              <AppText variant="body" color={lightColors.danger} accessibilityRole="alert">
                {error}
              </AppText>
            ) : null}

            {actions.canJoin ? (
              <AppButton
                label={s.join}
                accessibilityLabel={s.joinLabel}
                icon="add"
                disabled={join.isPending}
                onPress={() => void run(() => join.mutateAsync(detail.id))}
              />
            ) : null}

            {/* 기록 버튼을 머리말 바로 아래에 둔다(디자인 중심 2) */}
            {actions.record ? (
              <View style={styles.tightGroup}>
                <AppButton
                  label={s.record}
                  accessibilityLabel={s.recordLabel}
                  icon="record"
                  disabled={!actions.record.enabled}
                  onPress={() => router.push({ pathname: '/record/[challengeId]', params: { challengeId: detail.id } })}
                />
                {recordNote ? (
                  <AppText variant="caption" color={lightColors.textMuted} accessibilityRole="alert">
                    {recordNote}
                  </AppText>
                ) : null}
              </View>
            ) : null}

            {pendingRows.length > 0 ? (
              <View style={styles.section}>
                <AppText variant="heading" accessibilityRole="header">
                  {recordStrings.upload.sectionTitle}
                </AppText>
                {pendingRows.map((row) => (
                  <PendingJobCard
                    key={row.id}
                    row={row}
                    onRetry={() => void runJob(() => jobActions.retry(row.id))}
                    onRemove={() => void runJob(() => jobActions.remove(row.id))}
                  />
                ))}
              </View>
            ) : null}

            {myStats ? (
              <View
                accessible
                accessibilityLabel={`${rankingStrings.statsTitle}, ${myStats.join(', ')}`}
                style={[styles.card, styles.tightGroup]}
              >
                <AppText variant="heading" accessibilityRole="header">
                  {rankingStrings.statsTitle}
                </AppText>
                {/* 내 쌓인 양을 숫자보다 먼저 보인다(디자인 중심 1) */}
                {me ? <FillBar ratio={me.fill} /> : null}
                {myStats.map((line) => (
                  <AppText key={line} variant="body">
                    {line}
                  </AppText>
                ))}
              </View>
            ) : null}

            {detail.rankingEnabled ? (
              <AppButton
                label={rankingStrings.entry}
                accessibilityLabel={rankingStrings.entryLabel}
                variant="secondary"
                onPress={() => router.push({ pathname: '/challenge/[id]/ranking', params: { id: detail.id } })}
              />
            ) : null}

            {detail.joined ? (
              <MyTitleSection
                detail={detail}
                editing={editing}
                value={titleInput}
                saving={saveTitle.isPending}
                onChange={setTitleInput}
                onEdit={() => {
                  setTitleInput(detail.customTitle ?? '');
                  setError(null);
                  setEditing(true);
                }}
                onCancel={() => {
                  setEditing(false);
                  setError(null);
                }}
                onSave={() => void submitTitle()}
              />
            ) : null}

            <View style={styles.section}>
              <AppText variant="heading" accessibilityRole="header">
                {s.participants}
              </AppText>
              {detail.participants.length === 0 ? (
                <AppText variant="body" color={lightColors.textMuted}>
                  {s.participantsEmpty}
                </AppText>
              ) : null}
              {detail.participants.map((p) => (
                <ParticipantRow
                  key={p.userId}
                  p={p}
                  uri={p.avatarPath ? avatarUrls?.[p.avatarPath] : null}
                  nudge={nudgeFor(p.userId)}
                  nudging={sendNudge.isPending}
                  onNudge={() => nudge(p.userId)}
                  onOpenReel={() =>
                    router.push({
                      pathname: '/challenge/[id]/reel/[userId]/[day]',
                      params: { id: detail.id, userId: p.userId, day: detail.today },
                    })
                  }
                />
              ))}
            </View>
          </View>
        }
        footer={
          <View style={styles.content}>
            {canManage.data === true ? (
              <AppButton
                label={challengeStrings.edit.entry}
                accessibilityLabel={challengeStrings.edit.entryLabel}
                variant="secondary"
                icon="settings"
                onPress={() => router.push({ pathname: '/challenge-edit/[id]', params: { id: detail.id } })}
              />
            ) : null}

            {actions.canLeave ? (
              <AppButton
                label={s.leave}
                accessibilityLabel={s.leaveLabel}
                variant="secondary"
                textColor={lightColors.danger}
                borderColor={lightColors.danger}
                disabled={leave.isPending}
                onPress={confirmLeave}
              />
            ) : null}
          </View>
        }
      />
    </SafeAreaView>
  );
}

function MyTitleSection({
  detail,
  editing,
  value,
  saving,
  onChange,
  onEdit,
  onCancel,
  onSave,
}: {
  detail: ChallengeDetail;
  editing: boolean;
  value: string;
  saving: boolean;
  onChange: (v: string) => void;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const s = challengeStrings.detail;
  // 큰 글씨 모드면 입력 글자도 키운다(AUTH-R6).
  const inputFontSize = useFontSize(typeScale.body.size);
  const maxFontScale = useMaxFontScale();
  if (!editing) {
    return (
      <AppButton label={s.myTitleEdit} accessibilityLabel={s.myTitleEditLabel} variant="secondary" onPress={onEdit} />
    );
  }
  return (
    <View style={styles.tightGroup}>
      <TextInput
        maxFontSizeMultiplier={maxFontScale}
        value={value}
        onChangeText={onChange}
        placeholder={s.myTitlePlaceholder}
        accessibilityLabel={s.myTitleInputLabel}
        accessibilityHint={s.myTitleHint}
        autoCorrect={false}
        placeholderTextColor={lightColors.textMuted}
        style={[styles.input, { fontSize: inputFontSize }]}
      />
      <AppText variant="caption" color={lightColors.textMuted}>
        {s.myTitleHint}
      </AppText>
      <View style={styles.buttonRow}>
        <AppButton
          label={s.myTitleCancel}
          accessibilityLabel={s.myTitleCancelLabel}
          variant="secondary"
          disabled={saving}
          onPress={onCancel}
          style={styles.flex1}
        />
        <AppButton
          label={s.myTitleSave}
          accessibilityLabel={s.myTitleSaveLabel}
          disabled={saving}
          onPress={onSave}
          style={styles.flex2}
        />
      </View>
    </View>
  );
}

function ParticipantRow({
  p,
  uri,
  nudge,
  nudging,
  onNudge,
  onOpenReel,
}: {
  p: ParticipantView;
  uri: string | null | undefined;
  /** 찌르기 버튼 상태. 나·대상 목록에 없는 사람·참여 전·기간 밖이면 null */
  nudge: NudgeButtonState | null;
  nudging: boolean;
  onNudge: () => void;
  onOpenReel: () => void;
}) {
  const s = challengeStrings.detail;
  const name = p.isMe ? `${p.nickname} (${s.me})` : p.nickname;
  const hasToday = p.todayCount > 0;
  return (
    <View style={[styles.card, styles.tightGroup]}>
      <View style={styles.participantHead}>
        <Avatar name={p.nickname} label={s.avatarLabel(p.nickname)} uri={uri} size={touch.min} />
        <View style={styles.participantText}>
          <AppText variant="label">{name}</AppText>
          {/* 쌓인 양을 숫자보다 먼저 보인다(디자인 중심 1) */}
          <FillBar ratio={p.fill} />
          <AppText variant="body" color={lightColors.textMuted}>
            {p.progress}
          </AppText>
          {p.streak > 0 ? (
            <AppText variant="caption" color={lightColors.textMuted}>
              {s.streak(p.streak)}
            </AppText>
          ) : null}
        </View>
      </View>
      <Pressable
        accessibilityRole={hasToday ? 'button' : 'text'}
        accessibilityLabel={hasToday ? s.todayLabel(p.nickname, p.todayCount) : s.todayNoneLabel(p.nickname)}
        accessibilityState={{ disabled: !hasToday }}
        disabled={!hasToday}
        onPress={onOpenReel}
        style={[styles.today, hasToday ? styles.todayOn : styles.todayOff]}
      >
        <AppText variant="label" color={hasToday ? lightColors.onAccent : lightColors.textMuted}>
          {hasToday ? s.todayCount(p.todayCount) : s.todayNone}
        </AppText>
      </Pressable>
      {nudge && !p.isMe ? <NudgeButton state={nudge} name={p.nickname} sending={nudging} onPress={onNudge} /> : null}
    </View>
  );
}

/** 아직 올라가지 않은 내 기록 한 장(REC-R6, REC-R14): 상태 문구와 이유, 멈춤이면 "다시 시도", 못 올렸으면 "삭제" */
function PendingJobCard({ row, onRetry, onRemove }: { row: PendingJobRow; onRetry: () => void; onRemove: () => void }) {
  const u = recordStrings.upload;
  return (
    <View style={[styles.card, styles.tightGroup]} accessibilityLabel={`${row.title}, ${row.label}`}>
      <AppText variant="label">{row.title}</AppText>
      <AppText variant="body" color={row.canRemove ? lightColors.danger : lightColors.textMuted}>
        {row.label}
      </AppText>
      {row.message ? (
        <AppText variant="body" color={lightColors.textMuted}>
          {row.message}
        </AppText>
      ) : null}
      {row.canRetry || row.canRemove ? (
        <View style={styles.buttonRow}>
          {row.canRetry ? (
            <AppButton
              label={u.retry}
              accessibilityLabel={row.retryLabel}
              icon="refresh"
              onPress={onRetry}
              style={styles.flex1}
            />
          ) : null}
          {row.canRemove ? (
            <AppButton
              label={u.remove}
              accessibilityLabel={row.removeLabel}
              variant="secondary"
              icon="trash"
              textColor={lightColors.danger}
              borderColor={lightColors.danger}
              onPress={onRemove}
              style={styles.flex1}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  content: { paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.lg },
  row: { flexDirection: 'row' },
  headerText: { gap: space.xs },
  section: { gap: space.md },
  tightGroup: { gap: space.sm },
  card: { backgroundColor: lightColors.surface, borderRadius: radius.lg, padding: space.lg, ...shadow.card },
  buttonRow: { flexDirection: 'row', gap: space.md },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  input: {
    minHeight: control.buttonHeight,
    borderWidth: 1,
    borderColor: lightColors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    backgroundColor: lightColors.surface,
    color: lightColors.text,
  },
  participantHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  participantText: { flex: 1, gap: space.xs },
  today: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.md },
  todayOn: { backgroundColor: lightColors.accent },
  todayOff: { backgroundColor: lightColors.surfaceMuted },
});
