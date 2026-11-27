import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, AppText, InitialAvatar, colors, useFontSize, useMaxFontScale } from '@/components/ui';
import {
  OnboardingError,
  authKeys,
  authStrings,
  pickAvatarImage,
  saveOnboarding,
  socialDefaults,
  useSession,
  validateOnboarding,
} from '@/src/features/auth';

// 처음 로그인한 사람의 닉네임·사진·만 14세 확인(AUTH-R3, R4, R5, R11, R12).
// 저장하기 전에는 그룹 화면으로 들어갈 수 없다(_layout의 분기). 소셜 값은 기본값으로만 채운다.
export default function OnboardingScreen() {
  const s = authStrings.onboarding;
  const { session } = useSession();
  const queryClient = useQueryClient();
  const defaults = socialDefaults(session?.userMetadata);

  const [nickname, setNickname] = useState(defaults.nickname);
  const [avatarSource, setAvatarSource] = useState<string | null>(defaults.avatarUrl);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputFontSize = useFontSize(18);
  const maxFontScale = useMaxFontScale();

  const check = validateOnboarding({ nickname, ageConfirmed });

  const pick = async () => {
    const uri = await pickAvatarImage();
    if (uri) setAvatarSource(uri);
  };

  const submit = async () => {
    if (!session) return;
    if (!check.ok) {
      setError(authStrings.onboardingErrors[check.code]);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveOnboarding({ uid: session.userId, nickname, ageConfirmed, avatarSource });
      // 프로필이 다시 읽히면 _layout이 첫 화면으로 보낸다.
      await queryClient.invalidateQueries({ queryKey: authKeys.profile(session.userId) });
    } catch (e) {
      setError(authStrings.onboardingErrors[e instanceof OnboardingError ? e.code : 'save_failed']);
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
          <AppText size={28} weight="bold" accessibilityRole="header">
            {s.title}
          </AppText>
          <AppText color={colors.muted}>{s.subtitle}</AppText>

          <View style={{ alignItems: 'center', gap: 12 }}>
            {avatarSource ? (
              <Image
                source={{ uri: avatarSource }}
                accessibilityLabel={authStrings.avatar.photoLabel}
                style={{ width: 96, height: 96, borderRadius: 48 }}
              />
            ) : (
              <InitialAvatar name={nickname} label={authStrings.avatar.labelFor(nickname)} size={96} />
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AppButton
                label={s.avatarPick}
                accessibilityLabel={s.avatarPickLabel}
                background={colors.bg}
                textColor={colors.primary}
                borderColor={colors.primary}
                disabled={saving}
                onPress={() => void pick()}
              />
              {avatarSource ? (
                <AppButton
                  label={s.avatarRemove}
                  accessibilityLabel={s.avatarRemoveLabel}
                  background={colors.bg}
                  textColor={colors.muted}
                  borderColor={colors.border}
                  disabled={saving}
                  onPress={() => setAvatarSource(null)}
                />
              ) : null}
            </View>
            <AppText size={14} color={colors.muted}>
              {s.avatarCaption}
            </AppText>
          </View>

          <View style={{ gap: 6 }}>
            <AppText weight="bold">{s.nicknameLabel}</AppText>
            <TextInput
              maxFontSizeMultiplier={maxFontScale}
              value={nickname}
              onChangeText={setNickname}
              placeholder={s.nicknamePlaceholder}
              accessibilityLabel={s.nicknameLabel}
              accessibilityHint={s.nicknameHint}
              maxLength={20}
              autoCorrect={false}
              editable={!saving}
              style={{
                minHeight: 56,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 12,
                paddingHorizontal: 16,
                fontSize: inputFontSize,
                color: colors.text,
              }}
            />
            <AppText size={14} color={colors.muted}>
              {s.nicknameHint}
            </AppText>
          </View>

          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={s.ageLabel}
            accessibilityState={{ checked: ageConfirmed }}
            onPress={() => setAgeConfirmed((v) => !v)}
            style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}
          >
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 6,
                borderWidth: 2,
                borderColor: colors.primary,
                backgroundColor: ageConfirmed ? colors.primary : colors.bg,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {ageConfirmed ? <AppText color={colors.onPrimary}>✓</AppText> : null}
            </View>
            <AppText>{s.age}</AppText>
          </Pressable>

          {error ? (
            <AppText color={colors.error} accessibilityRole="alert">
              {error}
            </AppText>
          ) : null}

          <AppButton
            label={saving ? s.saving : s.submit}
            accessibilityLabel={s.submitLabel}
            disabled={saving || !check.ok}
            onPress={() => void submit()}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
