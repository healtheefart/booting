import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, AppText, colors, useFontSize, useMaxFontScale } from '@/components/ui';
import { errorMessage, groupNameSchema, groupStrings, useCreateGroup } from '@/src/features/groups';

// 그룹 만들기(모달). 이름 검사는 편의용이고 최종 판정은 DB(create_group)가 한다.
export default function GroupNewScreen() {
  const s = groupStrings.create;
  const router = useRouter();
  const create = useCreateGroup();
  const [name, setName] = useState('');
  const inputFontSize = useFontSize(18);
  const maxFontScale = useMaxFontScale();
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const parsed = groupNameSchema.safeParse(name);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? '');
      return;
    }
    setError(null);
    try {
      const id = await create.mutateAsync(parsed.data);
      router.replace({ pathname: '/group/[id]', params: { id } });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ padding: 24, gap: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText size={24} weight="bold" accessibilityRole="header">
              {s.title}
            </AppText>
            <AppButton
              label={groupStrings.common.close}
              accessibilityLabel={s.closeLabel}
              background={colors.bg}
              textColor={colors.primary}
              borderColor={colors.border}
              onPress={() => router.back()}
            />
          </View>
          <View style={{ gap: 6 }}>
            <AppText weight="bold">{s.nameLabel}</AppText>
            <TextInput
              maxFontSizeMultiplier={maxFontScale}
              value={name}
              onChangeText={setName}
              placeholder={s.namePlaceholder}
              accessibilityLabel={s.nameLabel}
              accessibilityHint={s.nameHint}
              maxLength={40}
              autoCorrect={false}
              editable={!create.isPending}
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
              {s.nameHint}
            </AppText>
          </View>
          {error ? (
            <AppText color={colors.error} accessibilityRole="alert">
              {error}
            </AppText>
          ) : null}
          <AppButton
            label={create.isPending ? s.saving : s.submit}
            accessibilityLabel={s.submitLabel}
            disabled={create.isPending}
            onPress={() => void submit()}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
