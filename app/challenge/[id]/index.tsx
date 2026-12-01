import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors, useFontSize, useMaxFontScale } from '@/components/ui';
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
import { useAvatarUrls } from '@/src/features/groups';
import {
  NudgeButton,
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
import { nextWakeAt, useRerenderAt } from '@/src/lib/wake';

// 챌린지 상세(CHL-R6~R9, R13, R16, R17, REC-R7): 참여·참여 취소, 내 제목, 참여자 진행률,
// 멤버별 "오늘" 카드(하루 영상, Task 17), 기록하기 버튼. 기록 버튼은 서버 기록에 올리는 중인 기록을 더해서 판정한다.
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
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row' }}>
          <AppButton
            label={c.back}
            accessibilityLabel={c.backLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.border}
            onPress={goBack}
          />
        </View>

        <View style={{ gap: 4 }}>
          <AppText size={24} weight="bold" accessibilityRole="header">
            <IconTitle icon={detail.icon} title={detail.myTitle} />
          </AppText>
          {detail.customTitle !== null ? (
            <AppText size={14} color={colors.muted}>
              {s.defaultTitle(detail.title)}
            </AppText>
          ) : null}
          <AppText color={colors.muted}>{s.typeAndGoal(typeNames[detail.type], goalSummary(detail))}</AppText>
          <AppText color={colors.muted}>{s.period(monthDay(detail.startDate), monthDay(detail.endDate))}</AppText>
          {actions.phase === 'upcoming' ? (
            <AppText weight="bold" color={colors.primary}>
              {s.upcoming(monthDay(detail.startDate))}
            </AppText>
          ) : null}
          {actions.phase === 'ended' ? (
            <AppText weight="bold" color={colors.muted}>
              {s.ended}
            </AppText>
          ) : null}
        </View>

        {error ? (
          <AppText color={colors.error} accessibilityRole="alert">
            {error}
          </AppText>
        ) : null}

        {myStats ? (
          <View
            accessible
            accessibilityLabel={`${rankingStrings.statsTitle}, ${myStats.join(', ')}`}
            style={{ gap: 4, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}
          >
            <AppText size={18} weight="bold" accessibilityRole="header">
              {rankingStrings.statsTitle}
            </AppText>
            {myStats.map((line) => (
              <AppText key={line}>{line}</AppText>
            ))}
          </View>
        ) : null}

        {detail.rankingEnabled ? (
          <AppButton
            label={rankingStrings.entry}
            accessibilityLabel={rankingStrings.entryLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.border}
            onPress={() => router.push({ pathname: '/challenge/[id]/ranking', params: { id: detail.id } })}
          />
        ) : null}

        {actions.canJoin ? (
          <AppButton
            label={s.join}
            accessibilityLabel={s.joinLabel}
            disabled={join.isPending}
            onPress={() => void run(() => join.mutateAsync(detail.id))}
          />
        ) : null}

        {actions.record ? (
          <View style={{ gap: 6 }}>
            <AppButton
              label={s.record}
              accessibilityLabel={s.recordLabel}
              disabled={!actions.record.enabled}
              onPress={() => router.push({ pathname: '/record/[challengeId]', params: { challengeId: detail.id } })}
            />
            {recordNote ? (
              <AppText color={colors.muted} accessibilityRole="alert">
                {recordNote}
              </AppText>
            ) : null}
          </View>
        ) : null}

        {pendingRows.length > 0 ? (
          <View style={{ gap: 8 }}>
            <AppText size={20} weight="bold" accessibilityRole="header">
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

        <View style={{ gap: 8 }}>
          <AppText size={20} weight="bold" accessibilityRole="header">
            {s.participants}
          </AppText>
          {detail.participants.length === 0 ? <AppText color={colors.muted}>{s.participantsEmpty}</AppText> : null}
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

        {canManage.data === true ? (
          <AppButton
            label={challengeStrings.edit.entry}
            accessibilityLabel={challengeStrings.edit.entryLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.border}
            onPress={() => router.push({ pathname: '/challenge-edit/[id]', params: { id: detail.id } })}
          />
        ) : null}

        {actions.canLeave ? (
          <AppButton
            label={s.leave}
            accessibilityLabel={s.leaveLabel}
            background={colors.bg}
            textColor={colors.error}
            borderColor={colors.error}
            disabled={leave.isPending}
            onPress={confirmLeave}
          />
        ) : null}
      </ScrollView>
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
  const inputFontSize = useFontSize(18);
  const maxFontScale = useMaxFontScale();
  if (!editing) {
    return (
      <AppButton
        label={s.myTitleEdit}
        accessibilityLabel={s.myTitleEditLabel}
        background={colors.bg}
        textColor={colors.primary}
        borderColor={colors.border}
        onPress={onEdit}
      />
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <TextInput
        maxFontSizeMultiplier={maxFontScale}
        value={value}
        onChangeText={onChange}
        placeholder={s.myTitlePlaceholder}
        accessibilityLabel={s.myTitleInputLabel}
        accessibilityHint={s.myTitleHint}
        autoCorrect={false}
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
      <AppText size={14} color={colors.muted}>
        {s.myTitleHint}
      </AppText>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <AppButton
          label={s.myTitleCancel}
          accessibilityLabel={s.myTitleCancelLabel}
          background={colors.bg}
          textColor={colors.primary}
          borderColor={colors.border}
          disabled={saving}
          onPress={onCancel}
          style={{ flex: 1 }}
        />
        <AppButton
          label={s.myTitleSave}
          accessibilityLabel={s.myTitleSaveLabel}
          disabled={saving}
          onPress={onSave}
          style={{ flex: 2 }}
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
    <View style={{ gap: 8, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={p.nickname} label={s.avatarLabel(p.nickname)} uri={uri} size={44} />
        <View style={{ flex: 1 }}>
          <AppText weight="bold">{name}</AppText>
          <AppText color={colors.muted}>{p.progress}</AppText>
          {p.streak > 0 ? (
            <AppText size={14} color={colors.muted}>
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
        style={{
          minHeight: 44,
          justifyContent: 'center',
          paddingHorizontal: 12,
          borderRadius: 10,
          backgroundColor: hasToday ? colors.primary : colors.bg,
          borderWidth: 1,
          borderColor: hasToday ? colors.primary : colors.border,
        }}
      >
        <AppText size={15} weight="bold" color={hasToday ? colors.onPrimary : colors.muted}>
          {`${s.todayCard} · ${hasToday ? s.todayCount(p.todayCount) : s.todayNone}`}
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
    <View
      style={{ gap: 8, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}
      accessibilityLabel={`${row.title}, ${row.label}`}
    >
      <AppText weight="bold">{row.title}</AppText>
      <AppText color={row.canRemove ? colors.error : colors.muted}>{row.label}</AppText>
      {row.message ? <AppText color={colors.muted}>{row.message}</AppText> : null}
      {row.canRetry || row.canRemove ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {row.canRetry ? (
            <AppButton label={u.retry} accessibilityLabel={row.retryLabel} onPress={onRetry} style={{ flex: 1 }} />
          ) : null}
          {row.canRemove ? (
            <AppButton
              label={u.remove}
              accessibilityLabel={row.removeLabel}
              background={colors.bg}
              textColor={colors.error}
              borderColor={colors.error}
              onPress={onRemove}
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
