import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText, colors } from '@/components/ui';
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
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText size={24} weight="bold" accessibilityRole="header">
              {s.title}
            </AppText>
            <AppButton
              label={challengeStrings.common.close}
              accessibilityLabel={s.closeLabel}
              background={colors.bg}
              textColor={colors.primary}
              borderColor={colors.border}
              onPress={onClose}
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
            <AppText color={colors.error} accessibilityRole="alert">
              {error}
            </AppText>
          ) : null}
          <AppButton
            label={update.isPending ? s.saving : s.save}
            accessibilityLabel={s.saveLabel}
            disabled={busy}
            onPress={() => void save()}
          />
          <AppButton
            label={s.delete}
            accessibilityLabel={s.deleteLabel}
            background={colors.bg}
            textColor={colors.error}
            borderColor={colors.error}
            disabled={busy}
            onPress={confirmDelete}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
