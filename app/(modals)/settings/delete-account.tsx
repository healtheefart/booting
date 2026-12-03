import * as Sentry from '@sentry/react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, AppText } from '@/components/ui';
import { authStrings, deleteMyAccount, isAppleSignInAvailable, useSession } from '@/src/features/auth';
import { usePendingInviteStore } from '@/src/features/groups';
import { clearLastValues, clearRecordContextCache, clearUploadQueue } from '@/src/features/records';
import { resetMergeJobs } from '@/src/features/reel';
import { lightColors, radius, space } from '@/src/lib/theme';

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
      // 설정의 로그아웃과 같은 정리(AUTH-R9): 합치기 작업·업로드 대기열·촬영 문맥·지난 입력값·쿼리 캐시·스토어
      clearQueue: async () => {
        await resetMergeJobs();
        await clearUploadQueue();
        await clearRecordContextCache();
        await clearLastValues();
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
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <AppText variant="title" accessibilityRole="header" style={styles.fill}>
            {s.title}
          </AppText>
          <AppButton
            label={s.close}
            accessibilityLabel={s.closeLabel}
            variant="ghost"
            icon="close"
            disabled={deleting}
            onPress={() => router.back()}
          />
        </View>

        <AppText variant="heading">{s.intro}</AppText>

        <View style={styles.group}>
          <AppText variant="label" accessibilityRole="header">
            {s.removedTitle}
          </AppText>
          {s.removed.map((line) => (
            <AppText key={line}>{`• ${line}`}</AppText>
          ))}
        </View>

        <View style={styles.group}>
          <AppText variant="label" accessibilityRole="header">
            {s.keptTitle}
          </AppText>
          {s.kept.map((line) => (
            <AppText key={line}>{`• ${line}`}</AppText>
          ))}
        </View>

        {provider === 'apple' && isAppleSignInAvailable ? (
          <AppText variant="caption" color={lightColors.textMuted}>
            {s.appleNote}
          </AppText>
        ) : null}

        {failed ? (
          <View style={styles.retry}>
            <AppText color={lightColors.danger} accessibilityRole="alert">
              {s.failed}
            </AppText>
            <AppButton
              label={s.retry}
              accessibilityLabel={s.retryLabel}
              variant="secondary"
              onPress={() => void doDelete()}
            />
          </View>
        ) : null}

        <AppButton
          label={deleting ? s.deleting : s.submit}
          accessibilityLabel={s.submitLabel}
          variant="danger"
          disabled={deleting || !session}
          onPress={confirm}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: lightColors.background },
  fill: { flex: 1 },
  content: { paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  group: { backgroundColor: lightColors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  retry: { gap: space.sm },
});
