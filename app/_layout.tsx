import NetInfo from '@react-native-community/netinfo';
import * as Sentry from '@sentry/react-native';
import { focusManager, onlineManager, QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Stack, useRouter, usePathname, type Href } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, AppState, Platform, View } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NoticeProvider } from '@/components/notice';
import { AppButton, AppText, TextScaleProvider, colors } from '@/components/ui';
import {
  authStrings,
  resolveRoute,
  shouldResetOnUserChange,
  textScale,
  useProfileQuery,
  useSession,
} from '@/src/features/auth';
import { useCanRecordNow } from '@/src/features/challenge-tab';
import { invalidateAfterUpload } from '@/src/features/challenges';
import { configureCareNotifications, useCareNotifications } from '@/src/features/care';
import { chatKeys, viewingChatGroupId } from '@/src/features/chat';
import { decidePendingInvite, usePendingInviteStore } from '@/src/features/groups';
import { useInvalidateOnUploaded } from '@/src/features/my-records';
import {
  clearLastValues,
  clearRecordContextCache,
  useOnRecordsUploaded,
  useRestoreRecordContexts,
  useUploadJobs,
  useUploadQueueRunner,
} from '@/src/features/records';
import { cleanupStaleOnStart, MergeProgressBar, resetMergeJobsSafely, setMergeUser } from '@/src/features/reel';
import { configureNotifications, useForgetPushTokens, usePushRegistration, usePushResponse } from '@/src/lib/push';
import { wireQueryManagers } from '@/src/lib/query-managers';
import { initSentry } from '@/src/lib/sentry';

// 오류 보고(QUALITY). 개인정보 정리 함수를 거친 이벤트만 나간다. DSN이 없으면 켜지 않는다.
initSentry(Sentry, process.env.EXPO_PUBLIC_SENTRY_DSN);

// 서버 상태는 TanStack Query. 로그아웃 때 이 인스턴스의 캐시를 비운다(settings 화면).
const queryClient = new QueryClient();
// 앱이 앞으로 오거나 네트워크가 돌아오면 오래된 쿼리를 다시 읽는다(폴링 없음, core-beliefs 10).
wireQueryManagers({ focusManager, onlineManager, appState: AppState, netInfo: NetInfo });
// 알림 표시 규칙(같은 그룹 채팅을 보는 중이면 숨김), 찌르기 알림 버튼, Android 기본 채널(CHAT-R8, SOC-R3).
// 챙겨주기 "확인" 버튼 카테고리도 등록한다(CARE-R4). 응답 처리는 PushRuntime의 useCareNotifications.
// 푸시 토큰 등록은 이 설정(Android 채널 만들기)이 끝난 뒤에 한다(PushRuntime).
const notificationsReady = configureNotifications(Notifications, {
  os: Platform.OS,
  maxImportance: AndroidImportance.MAX,
  viewingChatGroupId,
}).catch(() => undefined); // 웹·시뮬레이터 등 알림을 못 쓰는 환경이면 그대로 둔다
// 챙겨주기 "확인" 버튼 카테고리는 위 설정과 따로 등록한다(앞 설정이 실패해도 등록되게).
void configureCareNotifications(Notifications).catch(() => undefined);

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      {/* Android 15+는 키보드가 떠도 창이 줄지 않는다. 키보드 인셋을 직접 받아 KeyboardAvoidingView에 넘긴다(#250) */}
      <KeyboardProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" />
          <AuthGate />
        </QueryClientProvider>
      </KeyboardProvider>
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
  useResetOnUserChange(status, session?.userId ?? null);
  // 로그아웃 때 지우지 못한 푸시 토큰 다시 지우기(로그인 전후 모두, #103)
  useForgetPushTokens();
  // 기기에 저장한 촬영 문맥을 되살려 앱을 다시 켠 뒤에도 오프라인으로 찍게 한다(REC-R6, #75).
  useRestoreRecordContexts(status === 'ready' ? (session?.userId ?? null) : null);
  // 합치기: 지금 사용자(내 하루 영상 판정용)를 알리고, 앱 시작 때 지난 실행의 임시 폴더를 지운다(MY-R6, REEL-R12).
  const mergeUserId = session?.userId ?? null;
  useEffect(() => {
    setMergeUser(mergeUserId);
  }, [mergeUserId]);
  useEffect(() => {
    void cleanupStaleOnStart();
  }, []);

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
      <NoticeProvider>
        <View style={{ flex: 1 }}>
          {/* 합치는 중에 다른 화면으로 가도 위쪽 줄에 진행률·저장·공유가 보인다. 아래 화면을 밀어내서 머리줄을 가리지 않는다(MY-R6) */}
          {route === 'tabs' ? <MergeProgressBar /> : null}
          <View style={{ flex: 1 }}>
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
                <Stack.Screen name="challenge/[id]/ranking" />
                <Stack.Screen name="challenge/[id]/reel/[userId]/[day]" />
                <Stack.Screen name="my-records/[day]" />
                <Stack.Screen name="group/[id]/care/[reminderId]" />
                <Stack.Screen name="(modals)/care-new/[groupId]" options={{ presentation: 'modal' }} />
                <Stack.Screen name="(modals)/care-ack/[reminderId]" options={{ presentation: 'modal' }} />
                <Stack.Screen name="(modals)/settings" options={{ presentation: 'modal' }} />
                <Stack.Screen name="(modals)/settings/profile" options={{ presentation: 'modal' }} />
                <Stack.Screen name="(modals)/settings/blocked" options={{ presentation: 'modal' }} />
                <Stack.Screen name="(modals)/settings/delete-account" options={{ presentation: 'modal' }} />
                <Stack.Screen name="(modals)/group-new" options={{ presentation: 'modal' }} />
                <Stack.Screen name="(modals)/group-info/[id]" options={{ presentation: 'modal' }} />
                <Stack.Screen name="(modals)/group-bans/[id]" options={{ presentation: 'modal' }} />
                <Stack.Screen name="(modals)/challenge-new/[groupId]" options={{ presentation: 'modal' }} />
                <Stack.Screen name="(modals)/challenge-edit/[id]" options={{ presentation: 'modal' }} />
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
          </View>
        </View>
        <PendingInviteResume route={route} />
        {route === 'tabs' ? <UploadQueueRunner userId={session?.userId ?? null} /> : null}
        {route === 'tabs' ? <PushRuntime userId={session?.userId ?? null} /> : null}
      </NoticeProvider>
    </TextScaleProvider>
  );
}

/**
 * 로그아웃 버튼 없이 세션이 끝나거나(토큰 취소·만료) 다른 계정으로 바뀌면 이전 사용자의 쿼리 캐시와
 * 받아 둔 초대 코드를 비운다(AUTH-R9). 사용자 id가 없는 쿼리 키에 이전 사용자 데이터가 남지 않게 한다.
 * 판정은 shouldResetOnUserChange가 하고, 확인이 끝난(ready) 세션만 본다(네트워크 오류는 바뀐 것으로 보지 않는다).
 */
function useResetOnUserChange(status: 'loading' | 'ready' | 'error', userId: string | null) {
  const queryClient = useQueryClient();
  const prev = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (status !== 'ready') return;
    if (shouldResetOnUserChange(prev.current, userId)) {
      queryClient.clear();
      usePendingInviteStore.getState().take();
      // 이전 사용자의 합치기 작업(합친 영상 [저장][공유])과 임시 폴더도 지운다(AUTH-R9).
      void resetMergeJobsSafely();
      // 기기에 저장한 이전 사용자의 촬영 문맥도 지운다(REC-R6, 로그아웃 버튼 없이 세션이 끝난 경우).
      void clearRecordContextCache().catch(() => undefined);
      // 이전 사용자의 지난 입력값(고르기·예/아니요)도 지운다(REC-R19).
      void clearLastValues().catch(() => undefined);
    }
    prev.current = userId;
  }, [status, userId, queryClient]);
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
  // 기록이 올라가면 내 기록 목록·캘린더도 다시 읽는다(MY-R7).
  useInvalidateOnUploaded();
  return null;
}

/**
 * 로그인(온보딩 끝)한 동안 푸시 토큰 등록(AUTH-R7)과 알림 응답 이동(CHAT-R8, R14, SOC-R3).
 * 활동 소식은 챌린지 탭을 먼저 열고 그 위에 하루 영상을 연다(뒤로 가면 챌린지 탭, ADR-0024).
 * 찌르기 [기록하기]는 카드 버튼과 같은 규칙으로 지금 기록할 수 있을 때만 촬영 모달을 연다.
 * 챙겨주기 알림(care data)은 parsePushData가 걸러 usePushResponse가 버리고, useCareNotifications가 처리한다
 * ("확인" 버튼은 확인 후 확인 모달, 본문 탭은 확인 모달·상세·그룹 챙겨주기 탭, CARE-R4, R5, R9).
 */
function PushRuntime({ userId }: { userId: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const jobs = useUploadJobs(userId);
  const canRecord = useCanRecordNow(userId, jobs);
  usePushRegistration(userId, notificationsReady);
  useCareNotifications({ navigate: (href) => router.push(href as Href) });
  usePushResponse({
    canRecord,
    navigate: (plan) => {
      if (plan.path === '/') {
        router.navigate('/');
        return;
      }
      if (plan.overTabs) router.navigate('/');
      router.push(plan.path as Href);
    },
    // 앱이 켜져 있을 때 채팅·활동 소식을 받으면 그룹 목록 배지를 다시 읽는다(CHAT-R12)
    onForeground: (d) => {
      if (d.kind === 'chat' || d.kind === 'activity')
        void queryClient.invalidateQueries({ queryKey: chatKeys.unread() });
    },
  });
  return null;
}
