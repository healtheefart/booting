import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNotice } from '@/components/notice';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import {
  AlarmEditor,
  alarmStrings,
  planAlarmSave,
  saveChallengeAndAlarms,
  useChallengeAlarms,
  useSetChallengeAlarms,
  type AlarmDraft,
} from '@/src/features/challenge-alarms';
import {
  ChallengeEditFields,
  challengeStrings,
  editDraftOf,
  editErrorMessage,
  errorMessage,
  phaseOf,
  toEditPatch,
  useChallengeDetail,
  useDeleteChallenge,
  useUpdateChallenge,
  type ChallengeDetail,
  type EditDraft,
} from '@/src/features/challenges';
import { challengeChangedKeys } from '@/src/features/records';
import { lightColors, space, touch } from '@/src/lib/theme';

// 챌린지 고치기(모달, CHL-R11, R12, R15, R23): 제목·기간(종료일)·목표(예산)·랭킹 보기, 챌린지 알림, 삭제(두 번 확인).
// 만든 사람과 방장만 들어온다. 권한은 RPC(update_challenge, set_challenge_alarms, delete_challenge)가 다시 확인한다.
// [저장] 하나가 챌린지 내용과 알림을 함께 저장한다(#294). 알림은 바뀐 경우에만 set_challenge_alarms를 부르고,
// 알림 저장만 실패하면 닫지 않고 알림 절에 오류를 보인다. 끝난 챌린지는 알림을 바꿀 수 없어 알림 절을 보이지 않는다.
export default function ChallengeEditScreen() {
  const s = challengeStrings.edit;
  const c = challengeStrings.common;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  const query = useChallengeDetail(id, session?.userId ?? null);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (query.isPending) return <LoadingView label={c.loading} />;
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
  if (query.data === null) {
    return (
      <SafeAreaView style={styles.screen}>
        <MessageView
          title={c.notFound}
          body={c.notFoundBody}
          actionLabel={c.close}
          actionA11y={s.closeLabel}
          onAction={close}
        />
      </SafeAreaView>
    );
  }
  return <EditForm detail={query.data} onClose={close} />;
}

function EditForm({ detail, onClose }: { detail: ChallengeDetail; onClose: () => void }) {
  const s = challengeStrings.edit;
  const router = useRouter();
  const queryClient = useQueryClient();
  const update = useUpdateChallenge();
  const remove = useDeleteChallenge();
  const saveAlarms = useSetChallengeAlarms();
  const notice = useNotice();
  const [draft, setDraft] = useState<EditDraft>(() => editDraftOf(detail));
  const [error, setError] = useState<string | null>(null);
  // 끝난 챌린지는 알림 쿼리를 부르지 않는다. 편집값이 null이면 아직 고치지 않은 것(불러온 값 그대로)
  const showAlarms = phaseOf(detail.startDate, detail.endDate, detail.today) !== 'ended';
  const alarmQuery = useChallengeAlarms(detail.id, showAlarms);
  const [alarmValue, setAlarmValue] = useState<AlarmDraft | null>(null);
  const [alarmError, setAlarmError] = useState<string | null>(null);
  const busy = update.isPending || remove.isPending || saveAlarms.isPending;

  const refresh = () => {
    for (const queryKey of challengeChangedKeys(detail.id, detail.groupId)) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };

  const save = async () => {
    const parsed = toEditPatch(detail.type, detail.startDate, draft);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    // 알림 검증은 챌린지를 저장하기 전에 끝낸다(알림이 틀렸으면 아무것도 저장하지 않는다)
    const initial = showAlarms ? (alarmQuery.data ?? null) : null;
    const plan = planAlarmSave(initial, alarmValue ?? initial);
    setError(null);
    setAlarmError(null);
    try {
      const result = await saveChallengeAndAlarms(plan, {
        saveChallenge: async () => {
          await update.mutateAsync({ challengeId: detail.id, patch: parsed.patch });
        },
        saveAlarms: (settings) => saveAlarms.mutateAsync({ challengeId: detail.id, settings }),
      });
      if (!result.ok) {
        setAlarmError(result.alarmError);
        // 챌린지는 이미 저장됐을 수 있어(알림만 실패) 목록은 새로 읽는다
        if (plan.kind === 'save') refresh();
        return;
      }
      refresh();
      if (result.alarmsSaved) notice.show(alarmStrings.saved, 'success');
      onClose();
    } catch (e) {
      setError(editErrorMessage(e));
    }
  };

  const doDelete = async () => {
    setError(null);
    try {
      await remove.mutateAsync(detail.id);
      refresh();
      // 지운 챌린지 화면들을 닫고 첫 화면(챌린지 탭)으로 돌아간다.
      router.dismissAll();
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  // 삭제는 두 번 확인한다(CHL-R12): 한 번 더 "정말"을 묻는다.
  const confirmDelete = () =>
    Alert.alert(s.deleteConfirmTitle, s.deleteConfirmBody, [
      { text: s.deleteConfirmNo, style: 'cancel' },
      {
        text: s.deleteConfirmYes,
        style: 'destructive',
        onPress: () =>
          Alert.alert(s.deleteSureTitle, s.deleteSureBody, [
            { text: s.deleteSureNo, style: 'cancel' },
            { text: s.deleteSureYes, style: 'destructive', onPress: () => void doDelete() },
          ]),
      },
    ]);

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex1} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.titleRow}>
            <AppText variant="title" accessibilityRole="header" style={styles.flexShrink}>
              {s.title}
            </AppText>
            <AppButton
              label={challengeStrings.common.close}
              accessibilityLabel={s.closeLabel}
              variant="ghost"
              icon="close"
              onPress={onClose}
              style={styles.closeButton}
            />
          </View>
          <ChallengeEditFields
            type={detail.type}
            startDate={detail.startDate}
            draft={draft}
            onChange={(next) => {
              setDraft(next);
              setError(null);
            }}
          />
          {error ? (
            <AppText variant="body" color={lightColors.danger} accessibilityRole="alert">
              {error}
            </AppText>
          ) : null}
          {showAlarms ? (
            <AlarmSection
              query={alarmQuery}
              value={alarmValue}
              disabled={busy}
              error={alarmError}
              onChange={(next) => {
                setAlarmValue(next);
                setAlarmError(null);
              }}
            />
          ) : null}
          <AppButton
            label={update.isPending || saveAlarms.isPending ? s.saving : s.save}
            accessibilityLabel={s.saveLabel}
            icon="check"
            disabled={busy}
            onPress={() => void save()}
          />
          <AppButton
            label={s.delete}
            accessibilityLabel={s.deleteLabel}
            variant="secondary"
            icon="trash"
            textColor={lightColors.danger}
            borderColor={lightColors.danger}
            disabled={busy}
            onPress={confirmDelete}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** 챌린지 알림 편집 절(CHL-R23). 읽기·로딩·재시도만 맡고, 편집값과 저장은 EditForm의 [저장]이 한다 */
function AlarmSection({
  query,
  value,
  disabled,
  error,
  onChange,
}: {
  query: ReturnType<typeof useChallengeAlarms>;
  value: AlarmDraft | null;
  disabled: boolean;
  error: string | null;
  onChange: (next: AlarmDraft) => void;
}) {
  if (query.isPending) return <AppText color={lightColors.textMuted}>{challengeStrings.common.loading}</AppText>;
  if (query.isError) {
    return (
      <View style={styles.alarmSection}>
        <AppText color={lightColors.danger} accessibilityRole="alert">
          {alarmStrings.loadFailed}
        </AppText>
        <AppButton
          label={challengeStrings.common.retry}
          accessibilityLabel={challengeStrings.common.retryLabel}
          variant="secondary"
          onPress={() => void query.refetch()}
        />
      </View>
    );
  }
  return (
    <View style={styles.alarmSection}>
      <AlarmEditor value={value ?? query.data} disabled={disabled} onChange={onChange} />
      {error ? (
        <AppText variant="body" color={lightColors.danger} accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  alarmSection: { gap: space.md },
  screen: { flex: 1, backgroundColor: lightColors.background },
  flex1: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  content: { paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.xl },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  closeButton: { minHeight: touch.min, paddingHorizontal: space.sm },
});
