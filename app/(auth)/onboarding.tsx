import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '@/components/icon';
import { AppButton, AppText, AppTextInput, InitialAvatar } from '@/components/ui';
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
import { lightColors, radius, space } from '@/src/lib/theme';

const AVATAR = 96;
const CHECKBOX = 28;

// 처음 로그인한 사람의 닉네임·사진·만 14세 확인(AUTH-R3, R4, R5, R11, R12).
// 저장하기 전에는 그룹 화면으로 들어갈 수 없다(_layout의 분기). 소셜 값은 기본값으로만 채운다.
export default function OnboardingScreen() {
  const s = authStrings.onboarding;
  const { session } = useSession();
  const queryClient = useQueryClient();
  const defaults = socialDefaults(session?.userMetadata);

  const [nickname, setNickname] = useState(defaults.nickname);
  const [avatarSource, setAvatarSource] = useState<string | null>(defaults.avatarUrl);
  // 만 14세 확인은 사람이 직접 눌러야 한다(AUTH-R11). 처음 값은 항상 false.
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.fill} behavior="padding" automaticOffset>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.intro}>
            <AppText variant="title" accessibilityRole="header">
              {s.title}
            </AppText>
            <AppText color={lightColors.textMuted}>{s.subtitle}</AppText>
          </View>

          <View style={styles.avatarBlock}>
            {avatarSource ? (
              <Image
                source={{ uri: avatarSource }}
                accessibilityLabel={authStrings.avatar.photoLabel}
                style={styles.avatar}
              />
            ) : (
              <InitialAvatar name={nickname} label={authStrings.avatar.labelFor(nickname)} size={AVATAR} />
            )}
            <View style={styles.avatarButtons}>
              <AppButton
                label={s.avatarPick}
                accessibilityLabel={s.avatarPickLabel}
                variant="secondary"
                icon="image"
                disabled={saving}
                onPress={() => void pick()}
              />
              {avatarSource ? (
                <AppButton
                  label={s.avatarRemove}
                  accessibilityLabel={s.avatarRemoveLabel}
                  variant="ghost"
                  textColor={lightColors.textMuted}
                  disabled={saving}
                  onPress={() => setAvatarSource(null)}
                />
              ) : null}
            </View>
            <AppText variant="caption" color={lightColors.textMuted}>
              {s.avatarCaption}
            </AppText>
          </View>

          <View style={styles.field}>
            <AppTextInput
              label={s.nicknameLabel}
              value={nickname}
              onChangeText={setNickname}
              placeholder={s.nicknamePlaceholder}
              accessibilityHint={s.nicknameHint}
              maxLength={20}
              autoCorrect={false}
              editable={!saving}
            />
            <AppText variant="caption" color={lightColors.textMuted}>
              {s.nicknameHint}
            </AppText>
          </View>

          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={s.ageLabel}
            accessibilityState={{ checked: ageConfirmed }}
            onPress={() => setAgeConfirmed((v) => !v)}
            style={({ pressed }) => [styles.ageRow, pressed && styles.agePressed]}
          >
            <View style={[styles.checkbox, ageConfirmed && styles.checkboxOn]}>
              {ageConfirmed ? <Icon name="check" size={20} color={lightColors.onAccent} /> : null}
            </View>
            <AppText style={styles.fill}>{s.age}</AppText>
          </Pressable>

          {error ? (
            <AppText color={lightColors.danger} accessibilityRole="alert">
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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: lightColors.background },
  fill: { flex: 1 },
  content: { paddingHorizontal: space.screen, paddingVertical: space.xl, gap: space.xl },
  intro: { gap: space.sm },
  avatarBlock: { alignItems: 'center', gap: space.md },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, backgroundColor: lightColors.accentSoft },
  avatarButtons: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', justifyContent: 'center' },
  field: { gap: space.xs },
  ageRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    backgroundColor: lightColors.surface,
  },
  agePressed: { backgroundColor: lightColors.surfaceMuted },
  checkbox: {
    width: CHECKBOX,
    height: CHECKBOX,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: lightColors.accent,
    backgroundColor: lightColors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: lightColors.accent },
});
