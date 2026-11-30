import * as Sentry from '@sentry/react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, AppText, colors } from '@/components/ui';
import { authStrings, deleteMyAccount, isAppleSignInAvailable, useSession } from '@/src/features/auth';
import { usePendingInviteStore } from '@/src/features/groups';
import { clearRecordContextCache, clearUploadQueue } from '@/src/features/records';
import { resetMergeJobs } from '@/src/features/reel';

// 설정 → 계정 삭제(모달, 깊이에 세지 않는다, SOC-R7·R13). 지워지는 것·남는 것 안내 → [계정 삭제] → 확인(두 번째) → 삭제.
// Apple 로그인 사용자는 확인 뒤 Apple 로그인을 한 번 더 한다(취소하면 아무것도 지우지 않는다).
// Apple 로그인을 할 수 없는 기기(Android)에서는 재로그인 없이 진행한다(토큰 철회만 건너뜀, ADR-0027).
// 성공하면 로그아웃과 같은 정리를 하고, 세션이 사라지면 _layout이 로그인 화면으로 보낸다. 실패하면 [다시 시도].
export default function DeleteAccountScreen() {
  const s = authStrings.deleteAccount;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session } = useSession();
  const provider = session?.provider ?? null;
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  const doDelete = async () => {
    setDeleting(true);
    setFailed(false);
    const result = await deleteMyAccount({
      provider,
      // 설정의 로그아웃과 같은 정리(AUTH-R9): 합치기 작업·업로드 대기열·촬영 문맥·쿼리 캐시·스토어
      clearQueue: async () => {
        await resetMergeJobs();
        await clearUploadQueue();
        await clearRecordContextCache();
      },
      clearQueryCache: () => queryClient.clear(),
      resetStores: () => usePendingInviteStore.setState({ code: null }),
      report: (e) => {
        Sentry.captureException(e);
      },
    });
    if (result.status === 'deleted') return; // 세션이 사라지면 로그인 화면으로 간다
    setDeleting(false);
    if (result.status === 'error') setFailed(true);
  };

  const confirm = () =>
    Alert.alert(s.confirmTitle, s.confirmBody, [
      { text: s.cancel, style: 'cancel' },
      { text: s.confirm, style: 'destructive', onPress: () => void doDelete() },
    ]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <AppText size={24} weight="bold" accessibilityRole="header">
            {s.title}
          </AppText>
          <AppButton
            label={s.close}
            accessibilityLabel={s.closeLabel}
            background={colors.bg}
            textColor={colors.primary}
            borderColor={colors.border}
            disabled={deleting}
            onPress={() => router.back()}
          />
        </View>

        <AppText weight="bold">{s.intro}</AppText>

        <View style={{ gap: 4 }}>
          <AppText weight="bold">{s.removedTitle}</AppText>
          {s.removed.map((line) => (
            <AppText key={line}>{`• ${line}`}</AppText>
          ))}
        </View>

        <View style={{ gap: 4 }}>
          <AppText weight="bold">{s.keptTitle}</AppText>
          {s.kept.map((line) => (
            <AppText key={line}>{`• ${line}`}</AppText>
          ))}
        </View>

        {provider === 'apple' && isAppleSignInAvailable ? (
          <AppText size={14} color={colors.muted}>
            {s.appleNote}
          </AppText>
        ) : null}

        {failed ? (
          <View style={{ gap: 8 }}>
            <AppText color={colors.error} accessibilityRole="alert">
              {s.failed}
            </AppText>
            <AppButton label={s.retry} accessibilityLabel={s.retryLabel} onPress={() => void doDelete()} />
          </View>
        ) : null}

        <AppButton
          label={deleting ? s.deleting : s.submit}
          accessibilityLabel={s.submitLabel}
          background={colors.bg}
          textColor={colors.error}
          borderColor={colors.error}
          disabled={deleting || !session}
          onPress={confirm}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
