import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppButton, AppText, TextScaleProvider, colors } from '@/components/ui';
import { authStrings, resolveRoute, textScale, useProfileQuery, useSession } from '@/src/features/auth';

// 서버 상태는 TanStack Query. 로그아웃 때 이 인스턴스의 캐시를 비운다(settings 화면).
const queryClient = new QueryClient();

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <AuthGate />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        gap: 12,
        backgroundColor: colors.bg,
      }}
    >
      {children}
    </View>
  );
}

/** 세션·프로필 상태로 보여 줄 화면 묶음을 고른다(AUTH-R3, R8). 판단은 resolveRoute가 한다. */
function AuthGate() {
  const { status, session, retry } = useSession();
  const profileQuery = useProfileQuery(session?.userId ?? null);
  const s = authStrings.gate;

  // 오프라인이거나 서버 오류일 때 세션을 지우거나 온보딩으로 보내지 않고 다시 시도하게 한다(AUTH-R8).
  if (status === 'error' || (session !== null && profileQuery.isError)) {
    const onRetry = status === 'error' ? retry : () => void profileQuery.refetch();
    return (
      <Centered>
        <AppText size={20} weight="bold">
          {s.networkTitle}
        </AppText>
        <AppText color={colors.muted} style={{ textAlign: 'center' }}>
          {s.networkBody}
        </AppText>
        <AppButton label={s.retry} accessibilityLabel={s.retryLabel} onPress={onRetry} />
      </Centered>
    );
  }
  if (status === 'loading' || (session !== null && profileQuery.isPending)) {
    return (
      <Centered>
        <ActivityIndicator accessibilityLabel={s.loading} />
      </Centered>
    );
  }

  const profile = profileQuery.data ?? null;
  const route = resolveRoute({ hasSession: session !== null, profile });
  return (
    <TextScaleProvider scale={textScale(profile?.large_text)}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={route === 'login'}>
          <Stack.Screen name="(auth)/login" />
        </Stack.Protected>
        <Stack.Protected guard={route === 'onboarding'}>
          <Stack.Screen name="(auth)/onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={route === 'tabs'}>
          <Stack.Screen name="(tabs)/index" />
          <Stack.Screen name="(modals)/settings" options={{ presentation: 'modal' }} />
        </Stack.Protected>
        {/* OAuth 콜백은 로그인 전후 어느 쪽에서도 받아야 한다(booting://auth/callback) */}
        <Stack.Screen name="auth/callback" />
      </Stack>
    </TextScaleProvider>
  );
}
