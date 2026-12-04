import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { AppButton, AppText, AppTextInput } from '@/components/ui';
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
import { lightColors, space } from '@/src/lib/theme';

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
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator size="large" color={lightColors.accent} accessibilityLabel={s.loading} />
        <AppText color={lightColors.textMuted}>{s.loading}</AppText>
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
      onSaved={() => {
        refreshAfterProfileSave(queryClient);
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
  onSaved: () => void;
  onClose: () => void;
}) {
  const [nickname, setNickname] = useState(initialNickname);
  const [newAvatar, setNewAvatar] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedAvatarUrl = useAvatarUrls([avatarPath]).data?.[avatarPath ?? ''] ?? null;

  const check = validateProfileEdit({ nickname });
  const changed = newAvatar !== null || (check.ok ? check.nickname : nickname) !== initialNickname;

  const pick = async () => {
    const uri = await pickAvatarImage();
    if (uri) setNewAvatar(uri);
  };

  const submit = async () => {
    if (!check.ok) {
      setError(authStrings.profileEditErrors[check.code]);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveProfileEdit({ uid, nickname, avatarSource: newAvatar });
      onSaved();
    } catch (e) {
      setError(authStrings.profileEditErrors[e instanceof OnboardingError ? e.code : 'save_failed']);
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.fill} behavior="padding" automaticOffset>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <AppText variant="title" accessibilityRole="header" style={styles.fill}>
              {s.title}
            </AppText>
            <AppButton
              label={s.close}
              accessibilityLabel={s.closeLabel}
              variant="ghost"
              icon="close"
              disabled={saving}
              onPress={onClose}
            />
          </View>

          <View style={styles.avatarBlock}>
            <Avatar
              name={nickname}
              label={authStrings.avatar.labelFor(nickname)}
              uri={newAvatar ?? savedAvatarUrl}
              size={96}
            />
            <AppButton
              label={o.avatarPick}
              accessibilityLabel={o.avatarPickLabel}
              variant="secondary"
              icon="image"
              disabled={saving}
              onPress={() => void pick()}
            />
          </View>

          <View style={styles.field}>
            <AppTextInput
              label={o.nicknameLabel}
              value={nickname}
              onChangeText={setNickname}
              placeholder={o.nicknamePlaceholder}
              accessibilityHint={o.nicknameHint}
              maxLength={20}
              autoCorrect={false}
              editable={!saving}
            />
            <AppText variant="caption" color={lightColors.textMuted}>
              {o.nicknameHint}
            </AppText>
          </View>

          {error ? (
            <AppText color={lightColors.danger} accessibilityRole="alert">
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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: lightColors.background },
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.lg },
  content: { paddingHorizontal: space.screen, paddingVertical: space.lg, gap: space.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatarBlock: { alignItems: 'center', gap: space.md },
  field: { gap: space.xs },
});
