import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText } from '@/components/ui';
import { useSession } from '@/src/features/auth';
import {
  ChallengeEditFields,
  challengeStrings,
  editDraftOf,
  errorMessage,
  toEditPatch,
  useChallengeDetail,
  useDeleteChallenge,
  useUpdateChallenge,
  type ChallengeDetail,
  type EditDraft,
} from '@/src/features/challenges';
import { challengeChangedKeys } from '@/src/features/records';
import { lightColors, space, touch } from '@/src/lib/theme';

// 챌린지 고치기(모달, CHL-R11, R12, R15): 제목·기간(종료일)·목표(예산)·랭킹 보기, 삭제(두 번 확인).
// 만든 사람과 방장만 들어온다. 권한은 RPC(update_challenge, delete_challenge)가 다시 확인한다.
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
      <KeyboardAvoidingView style={styles.flex1} behavior="padding" automaticOffset>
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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  flex1: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  content: { paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.xl },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  closeButton: { minHeight: touch.min, paddingHorizontal: space.sm },
});
