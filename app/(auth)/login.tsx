import * as AppleAuthentication from 'expo-apple-authentication';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PolicyLinks } from '@/components/policy-links';
import { AppButton, AppText, colors } from '@/components/ui';
import {
  authStrings,
  isAppleSignInAvailable,
  signInWithAppleNative,
  signInWithProvider,
  type SignInResult,
} from '@/src/features/auth';

// 소셜 로그인 3종(AUTH-R1). iOS에서는 Apple 버튼을 같은 크기로 함께 보여 준다(App Store 4.8).
// 취소는 조용히 무시하고 오류만 다시 시도 안내를 보여 준다(AUTH-R2).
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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12 }}>
        <AppText size={32} weight="bold" accessibilityRole="header">
          {s.title}
        </AppText>
        <AppText color={colors.muted} style={{ marginBottom: 24 }}>
          {s.subtitle}
        </AppText>

        <AppButton
          label={s.kakao}
          accessibilityLabel={s.kakaoLabel}
          background={colors.kakao}
          textColor={colors.kakaoText}
          disabled={busy}
          onPress={() => void run(() => signInWithProvider('kakao'))}
        />
        <AppButton
          label={s.google}
          accessibilityLabel={s.googleLabel}
          background={colors.bg}
          textColor={colors.text}
          borderColor={colors.border}
          disabled={busy}
          onPress={() => void run(() => signInWithProvider('google'))}
        />
        {isAppleSignInAvailable ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={12}
            accessibilityLabel={s.appleLabel}
            style={{ width: '100%', height: 56, opacity: busy ? 0.5 : 1 }}
            onPress={() => {
              if (!busy) void run(signInWithAppleNative);
            }}
          />
        ) : null}

        {busy ? <ActivityIndicator accessibilityLabel={s.working} style={{ marginTop: 8 }} /> : null}
        {failed || error ? (
          <AppText color={colors.error} accessibilityRole="alert">
            {s.failed}
          </AppText>
        ) : null}
        <PolicyLinks />
      </View>
    </SafeAreaView>
  );
}
