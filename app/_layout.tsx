import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Stack, useRouter, usePathname } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppButton, AppText, TextScaleProvider, colors } from '@/components/ui';
import { authStrings, resolveRoute, textScale, useProfileQuery, useSession } from '@/src/features/auth';
import { invalidateAfterUpload } from '@/src/features/challenges';
import { decidePendingInvite, usePendingInviteStore } from '@/src/features/groups';
import { useOnRecordsUploaded, useUploadQueueRunner } from '@/src/features/records';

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
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="group/[id]/index" />
          <Stack.Screen name="challenge/[id]/index" />
          <Stack.Screen name="(modals)/settings" options={{ presentation: 'modal' }} />
          <Stack.Screen name="(modals)/group-new" options={{ presentation: 'modal' }} />
          <Stack.Screen name="(modals)/group-info/[id]" options={{ presentation: 'modal' }} />
          <Stack.Screen name="(modals)/challenge-new/[groupId]" options={{ presentation: 'modal' }} />
          <Stack.Screen
            name="(modals)/record/[challengeId]"
            options={{ presentation: 'modal', gestureEnabled: false }}
          />
        </Stack.Protected>
        {/* OAuth 콜백은 로그인 전후 어느 쪽에서도 받아야 한다(booting://auth/callback) */}
        <Stack.Screen name="auth/callback" />
        {/* 초대 링크는 로그인 전에도 열린다. 로그인 전이면 코드를 기억하고 안내한다(GRP-R6) */}
        <Stack.Screen name="invite/[code]" />
      </Stack>
      <PendingInviteResume route={route} />
      {route === 'tabs' ? <UploadQueueRunner userId={session?.userId ?? null} /> : null}
    </TextScaleProvider>
  );
}

/** 로그인 전에 받아 둔 초대 코드를 로그인·온보딩이 끝나면 한 번만 꺼내 참여 화면을 연다(GRP-R6). */
function PendingInviteResume({ route }: { route: 'login' | 'onboarding' | 'tabs' }) {
  const router = useRouter();
  const pathname = usePathname();
  const pendingCode = usePendingInviteStore((s) => s.code);
  useEffect(() => {
    const target = decidePendingInvite({ route, pendingCode, pathname });
    if (target === null) return;
    usePendingInviteStore.getState().take();
    router.push(target as '/invite/[code]');
  }, [route, pendingCode, pathname, router]);
  return null;
}

/** 로그인한 동안 업로드 대기열을 처리한다: 앱 시작, 앞으로 옴, 네트워크 복구, 미뤄 둔 시각(REC-R6, R14). 백그라운드 업로드는 하지 않는다. */
function UploadQueueRunner({ userId }: { userId: string | null }) {
  const queryClient = useQueryClient();
  useUploadQueueRunner(userId);
  // 기록이 서버에 올라가면 그 챌린지의 진행률·상세와 챌린지 탭을 다시 읽는다(설계 04 흐름 4).
  const onUploaded = useCallback(
    (challengeIds: string[]) => {
      void invalidateAfterUpload(queryClient, challengeIds);
    },
    [queryClient],
  );
  useOnRecordsUploaded(onUploaded);
  return null;
}
