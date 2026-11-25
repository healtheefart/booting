import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import {
  challengeStrings,
  detailActions,
  errorMessage,
  goalSummary,
  monthDay,
  normalizeCustomTitle,
  typeNames,
  useChallengeDetail,
  useJoinChallenge,
  useLeaveChallenge,
  useSetCustomTitle,
  type ChallengeDetail,
  type ParticipantView,
} from '@/src/features/challenges';
import { useAvatarUrls } from '@/src/features/groups';
import { formatWhen, useUploadJobs } from '@/src/features/records';

// 챌린지 상세(CHL-R6~R9, R13, R16, R17, REC-R7): 참여·참여 취소, 내 제목, 참여자 진행률,
// 멤버별 "오늘" 카드(하루 영상, Task 17), 기록하기 버튼. 기록 버튼은 서버 기록에 올리는 중인 기록을 더해서 판정한다.
export default function ChallengeDetailScreen() {
  const s = challengeStrings.detail;
  const c = challengeStrings.common;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  const userId = session?.userId ?? null;
  const query = useChallengeDetail(id, userId);
  const jobs = useUploadJobs(userId, id);
  const join = useJoinChallenge();
  const leave = useLeaveChallenge();
  const saveTitle = useSetCustomTitle();
  const [editing, setEditing] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const avatarUrls = useAvatarUrls((query.data?.participants ?? []).map((p) => p.avatarPath)).data;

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

  const now = new Date();
  const actions = detailActions(detail, jobs, now);
  const run = async (op: () => Promise<unknown>) => {
    setError(null);
    try {
      await op();
    } catch (e) {
      setError(errorMessage(e));
    }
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
    if (r.reason === 'ended') return s.recordEnded;
    return r.until ? s.recordLimit(formatWhen(r.until, now)) : null;
  })();

  const heading = detail.icon ? `${detail.icon} ${detail.myTitle}` : detail.myTitle;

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
            {heading}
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
              onOpenReel={() =>
                // 하루 영상 화면은 Task 17이 만든다(경로만 이어 둔다).
                router.push({
                  pathname: '/challenge/[id]/reel/[userId]/[day]',
                  params: { id: detail.id, userId: p.userId, day: detail.today },
                } as never)
              }
            />
          ))}
        </View>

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
          fontSize: 18,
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
  onOpenReel,
}: {
  p: ParticipantView;
  uri: string | null | undefined;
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
    </View>
  );
}
