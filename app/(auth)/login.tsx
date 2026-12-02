import * as AppleAuthentication from 'expo-apple-authentication';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PolicyLinks } from '@/components/policy-links';
import { AppButton, AppText } from '@/components/ui';
import {
  authStrings,
  isAppleSignInAvailable,
  signInWithAppleNative,
  signInWithProvider,
  type SignInResult,
} from '@/src/features/auth';
import { control, lightColors, radius, space } from '@/src/lib/theme';

// 소셜 로그인 3종(AUTH-R1). iOS에서는 Apple 버튼을 같은 크기로 함께 보여 준다(App Store 4.8).
// 취소는 조용히 무시하고 오류만 다시 시도 안내를 보여 준다(AUTH-R2).
// 버튼 모양은 각 사 가이드를 따른다: 카카오 노란 바탕·검은 글자, Google 흰 바탕·회색 테두리, Apple 시스템 버튼.
export default function LoginScreen() {
  const s = authStrings.login;
  const { error } = useLocalSearchParams<{ error?: string }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const run = async (start: () => Promise<SignInResult | { status: 'ignored' }>) => {
    setBusy(true);
    setFailed(false);
    try {
      const result = await start();
      // 성공하면 세션이 바뀌어 이 화면이 사라진다. 취소는 그대로 둔다.
      if (result.status === 'error') setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* 큰 글씨·작은 화면에서도 정책 링크와 겹치지 않게 스크롤한다 */}
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.body}>
          <View style={styles.intro}>
            <AppText variant="display" accessibilityRole="header">
              {s.title}
            </AppText>
            <AppText color={lightColors.textMuted}>{s.subtitle}</AppText>
          </View>

          <View style={styles.buttons}>
            <AppButton
              label={s.kakao}
              accessibilityLabel={s.kakaoLabel}
              background={lightColors.kakao}
              textColor={lightColors.kakaoText}
              disabled={busy}
              onPress={() => void run(() => signInWithProvider('kakao'))}
            />
            <AppButton
              label={s.google}
              accessibilityLabel={s.googleLabel}
              variant="secondary"
              textColor={lightColors.text}
              disabled={busy}
              onPress={() => void run(() => signInWithProvider('google'))}
            />
            {isAppleSignInAvailable ? (
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={radius.md}
                accessibilityLabel={s.appleLabel}
                style={[styles.apple, busy && styles.dimmed]}
                onPress={() => {
                  if (!busy) void run(signInWithAppleNative);
                }}
              />
            ) : null}

            {busy ? <ActivityIndicator color={lightColors.accent} accessibilityLabel={s.working} /> : null}
            {failed || error ? (
              <AppText color={lightColors.danger} accessibilityRole="alert">
                {s.failed}
              </AppText>
            ) : null}
          </View>
        </View>
        <PolicyLinks />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: lightColors.background },
  scroll: { flexGrow: 1, paddingBottom: space.lg },
  body: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: space.screen,
    paddingVertical: space.xl,
    gap: space.xxl,
  },
  intro: { gap: space.sm },
  buttons: { gap: space.md },
  apple: { width: '100%', height: control.buttonHeight },
  dimmed: { opacity: 0.5 },
});
