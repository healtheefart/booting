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
  alarmErrorMessage,
  alarmStrings,
  toAlarmSettings,
  useChallengeAlarms,
  useSetChallengeAlarms,
  type AlarmDraft,
} from '@/src/features/challenge-alarms';
import {
  ChallengeEditFields,
  challengeStrings,
  editDraftOf,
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
// 알림은 따로 저장한다([알림 저장], set_challenge_alarms). 끝난 챌린지는 알림을 바꿀 수 없어 알림 절을 보이지 않는다.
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
  const [draft, setDraft] = useState<EditDraft>(() => editDraftOf(detail));
  const [error, setError] = useState<string | null>(null);
  const busy = update.isPending || remove.isPending;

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
    setError(null);
    try {
      await update.mutateAsync({ challengeId: detail.id, patch: parsed.patch });
      refresh();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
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
          <AppButton
            label={update.isPending ? s.saving : s.save}
            accessibilityLabel={s.saveLabel}
            icon="check"
            disabled={busy}
            onPress={() => void save()}
          />
          {phaseOf(detail.startDate, detail.endDate, detail.today) !== 'ended' ? (
            <AlarmSection challengeId={detail.id} />
          ) : null}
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

/** 챌린지 알림 편집 절(CHL-R23). 지금 정해진 알림을 읽어 고치고 [알림 저장]으로 바꾼다 */
function AlarmSection({ challengeId }: { challengeId: string }) {
  const query = useChallengeAlarms(challengeId);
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
  return <AlarmForm challengeId={challengeId} initial={query.data} />;
}

function AlarmForm({ challengeId, initial }: { challengeId: string; initial: AlarmDraft }) {
  const saveAlarms = useSetChallengeAlarms();
  const notice = useNotice();
  const [value, setValue] = useState<AlarmDraft>(initial);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const parsed = toAlarmSettings(value);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError(null);
    try {
      await saveAlarms.mutateAsync({ challengeId, settings: parsed.value });
      notice.show(alarmStrings.saved, 'success');
    } catch (e) {
      setError(alarmErrorMessage(e));
    }
  };

  return (
    <View style={styles.alarmSection}>
      <AlarmEditor
        value={value}
        disabled={saveAlarms.isPending}
        onChange={(next) => {
          setValue(next);
          setError(null);
        }}
      />
      {error ? (
        <AppText variant="body" color={lightColors.danger} accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
      <AppButton
        label={saveAlarms.isPending ? alarmStrings.saving : alarmStrings.save}
        accessibilityLabel={alarmStrings.saveLabel}
        variant="secondary"
        icon="check"
        disabled={saveAlarms.isPending}
        onPress={() => void save()}
      />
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
