import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { AppButton, AppText, colors, useFontSize, useMaxFontScale } from '@/components/ui';
import {
  OnboardingError,
  authStrings,
  pickAvatarImage,
  refreshAfterProfileSave,
  saveProfileEdit,
  useProfileQuery,
  useSession,
  validateProfileEdit,
} from '@/src/features/auth';
import { useAvatarUrls } from '@/src/features/groups';

// 설정 → 프로필 수정(모달, 깊이에 세지 않는다). 닉네임과 아바타 다시 고르기(AUTH-R4, R5, #58).
// 저장하면 설정으로 돌아간다. 사진은 새로 고른 경우에만 올린다.
export default function ProfileEditScreen() {
  const s = authStrings.profileEdit;
  const o = authStrings.onboarding;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session } = useSession();
  const uid = session?.userId ?? null;
  const profile = useProfileQuery(uid).data ?? null;

  if (!uid || !profile) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: 24 }}>
        <AppText color={colors.muted}>{s.loading}</AppText>
      </SafeAreaView>
    );
  }
  return (
    <ProfileEditForm
      key={profile.id}
      uid={uid}
      initialNickname={profile.nickname ?? ''}
      avatarPath={profile.avatar_url}
      labels={{ s, o }}
      onSaved={async () => {
        await refreshAfterProfileSave(queryClient);
        router.back();
      }}
      onClose={() => router.back()}
    />
  );
}

function ProfileEditForm({
  uid,
  initialNickname,
  avatarPath,
  labels: { s, o },
  onSaved,
  onClose,
}: {
  uid: string;
  initialNickname: string;
  avatarPath: string | null;
  labels: { s: typeof authStrings.profileEdit; o: typeof authStrings.onboarding };
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const [nickname, setNickname] = useState(initialNickname);
  const [newAvatar, setNewAvatar] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputFontSize = useFontSize(18);
  const maxFontScale = useMaxFontScale();
  const savedAvatarUrl = useAvatarUrls([avatarPath]).data?.[avatarPath ?? ''] ?? null;

  const check = validateProfileEdit({ nickname });
  const changed = newAvatar !== null || (check.ok ? check.nickname : nickname) !== initialNickname;

  const pick = async () => {
    const uri = await pickAvatarImage();
    if (uri) setNewAvatar(uri);
  };

  const submit = async () => {
    if (!check.ok) {
      setError(authStrings.onboardingErrors[check.code]);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveProfileEdit({ uid, nickname, avatarSource: newAvatar });
      await onSaved();
    } catch (e) {
      setError(authStrings.onboardingErrors[e instanceof OnboardingError ? e.code : 'save_failed']);
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText size={24} weight="bold" accessibilityRole="header">
              {s.title}
            </AppText>
            <AppButton
              label={s.close}
              accessibilityLabel={s.closeLabel}
              background={colors.bg}
              textColor={colors.primary}
              borderColor={colors.border}
              disabled={saving}
              onPress={onClose}
            />
          </View>

          <View style={{ alignItems: 'center', gap: 12 }}>
            <Avatar
              name={nickname}
              label={authStrings.avatar.labelFor(nickname)}
              uri={newAvatar ?? savedAvatarUrl}
              size={96}
            />
            <AppButton
              label={o.avatarPick}
              accessibilityLabel={o.avatarPickLabel}
              background={colors.bg}
              textColor={colors.primary}
              borderColor={colors.primary}
              disabled={saving}
              onPress={() => void pick()}
            />
          </View>

          <View style={{ gap: 6 }}>
            <AppText weight="bold">{o.nicknameLabel}</AppText>
            <TextInput
              maxFontSizeMultiplier={maxFontScale}
              value={nickname}
              onChangeText={setNickname}
              placeholder={o.nicknamePlaceholder}
              accessibilityLabel={o.nicknameLabel}
              accessibilityHint={o.nicknameHint}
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
              {o.nicknameHint}
            </AppText>
          </View>

          {error ? (
            <AppText color={colors.error} accessibilityRole="alert">
              {error}
            </AppText>
          ) : null}

          <AppButton
            label={saving ? s.saving : s.save}
            accessibilityLabel={s.saveLabel}
            disabled={saving || !check.ok || !changed}
            onPress={() => void submit()}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
