import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppButton, AppText } from '@/components/ui';
import { authStrings, handleAuthCallbackUrl, useSession } from '@/src/features/auth';
import { lightColors, space } from '@/src/lib/theme';

// booting://auth/callback. 브라우저 인증 중 앱이 종료됐다가 콜드 스타트로 열려도 여기서 code를 교환한다(AUTH-R2).
// 같은 code는 로그인 화면의 브라우저 결과와 이 화면 중 먼저 온 한 곳에서만 교환된다.
export default function AuthCallbackScreen() {
  const s = authStrings.callback;
  const router = useRouter();
  const url = Linking.useLinkingURL();
  const { session } = useSession();

  useEffect(() => {
    if (!url) return;
    let alive = true;
    void handleAuthCallbackUrl(url).then((result) => {
      if (!alive) return;
      if (result.status === 'cancelled') router.replace('/login');
      else if (result.status === 'error') router.replace({ pathname: '/login', params: { error: '1' } });
      // success: 세션이 바뀌면 아래 effect가 이동시킨다. ignored: 다른 곳이 이미 교환 중이다.
    });
    return () => {
      alive = false;
    };
  }, [url, router]);

  // 로그인이 끝났으면 첫 화면으로(세션·프로필에 맞는 화면이 열린다).
  useEffect(() => {
    if (session) router.replace('/');
  }, [session, router]);

  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={lightColors.accent} accessibilityLabel={s.working} />
      <AppText color={lightColors.textMuted}>{s.working}</AppText>
      <AppButton
        label={s.back}
        accessibilityLabel={s.backLabel}
        variant="secondary"
        onPress={() => router.replace('/login')}
        style={styles.back}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.lg,
    paddingHorizontal: space.screen,
    backgroundColor: lightColors.background,
  },
  back: { marginTop: space.lg, alignSelf: 'stretch' },
});
