import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView, MessageView } from '@/components/state';
import { AppButton, AppText } from '@/components/ui';
import { isInviteCode } from '@/src/lib/deeplink';
import { lightColors, radius, space } from '@/src/lib/theme';
import { resolveRoute, useProfileQuery, useSession } from '@/src/features/auth';
import {
  errorMessage,
  groupStrings,
  useAcceptInvite,
  useInvitePreview,
  usePendingInviteStore,
} from '@/src/features/groups';

// booting://invite/{code}. 로그인·온보딩을 마친 사람에게는 그룹 이름과 인원을 보여 주고 참여를 받는다(GRP-R6).
// 아직이면 코드를 기기에 기억해 두고(usePendingInviteStore), 끝난 뒤 _layout이 이 화면을 다시 연다.
export default function InviteScreen() {
  const s = groupStrings.invite;
  const params = useLocalSearchParams<{ code: string }>();
  // 링크의 값은 믿지 않는다. 코드 모양이 아니면 저장하지도 서버에 묻지도 않는다.
  const valid = isInviteCode(params.code);
  const code = valid ? params.code : '';
  const router = useRouter();
  const { status, session } = useSession();
  const profile = useProfileQuery(session?.userId ?? null);
  const accept = useAcceptInvite();
  const [error, setError] = useState<string | null>(null);

  const loading = status === 'loading' || (session !== null && profile.isPending);
  const route = resolveRoute({ hasSession: session !== null, profile: profile.data ?? null });
  const ready = !loading && route === 'tabs';
  const preview = useInvitePreview(code, ready && valid);

  useEffect(() => {
    if (loading || !valid) return;
    if (route === 'tabs') {
      // 이 화면이 직접 처리하니 기억해 둔 코드는 비운다(다시 열리지 않게)
      usePendingInviteStore.getState().take();
    } else {
      usePendingInviteStore.getState().set(code);
    }
  }, [loading, route, code, valid]);

  const join = async () => {
    setError(null);
    try {
      const groupId = await accept.mutateAsync(code);
      router.replace({ pathname: '/group/[id]', params: { id: groupId } });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const goHome = () => router.replace('/');
  if (!valid) {
    return (
      <SafeAreaView style={styles.screen}>
        <MessageView title={s.notFound} actionLabel={s.home} actionA11y={s.homeLabel} onAction={goHome} />
      </SafeAreaView>
    );
  }
  if (loading) return <LoadingView label={s.loading} />;

  if (!ready) {
    const login = route === 'login';
    return (
      <SafeAreaView style={styles.screen}>
        <MessageView
          title={s.title}
          body={login ? s.loginFirst : s.onboardingFirst}
          actionLabel={login ? s.goLogin : s.goOnboarding}
          actionA11y={login ? s.goLoginLabel : s.goOnboardingLabel}
          onAction={() => router.replace(login ? '/login' : '/onboarding')}
        />
      </SafeAreaView>
    );
  }

  if (preview.isPending) return <LoadingView label={s.loading} />;
  if (preview.isError) {
    return (
      <MessageView
        title={errorMessage(preview.error)}
        actionLabel={groupStrings.common.retry}
        actionA11y={groupStrings.common.retryLabel}
        onAction={() => void preview.refetch()}
      />
    );
  }

  const data = preview.data;
  if (data === null || data.expired) {
    return (
      <SafeAreaView style={styles.screen}>
        <MessageView
          title={data === null ? s.notFound : s.expired}
          actionLabel={s.home}
          actionA11y={s.homeLabel}
          onAction={goHome}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.body}>
        <AppText variant="title" accessibilityRole="header">
          {s.title}
        </AppText>
        <View style={styles.card}>
          <AppText variant="heading">{s.groupLine(data.name)}</AppText>
          <AppText variant="body" color={lightColors.textMuted}>
            {s.countLine(data.member_count)}
          </AppText>
        </View>
        {error ? (
          <AppText color={lightColors.danger} accessibilityRole="alert">
            {error}
          </AppText>
        ) : null}
        <AppButton
          label={accept.isPending ? s.joining : s.join}
          accessibilityLabel={s.joinLabel}
          disabled={accept.isPending}
          onPress={() => void join()}
        />
        <AppButton variant="secondary" label={s.home} accessibilityLabel={s.homeLabel} onPress={goHome} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  body: {
    flex: 1,
    paddingHorizontal: space.screen,
    paddingVertical: space.xl,
    gap: space.lg,
    justifyContent: 'center',
  },
  card: { gap: space.xs, padding: space.lg, borderRadius: radius.lg, backgroundColor: lightColors.surface },
});
