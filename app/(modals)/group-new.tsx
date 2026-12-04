import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, AppText, AppTextInput } from '@/components/ui';
import { errorMessage, groupNameSchema, groupStrings, useCreateGroup } from '@/src/features/groups';
import { lightColors, space } from '@/src/lib/theme';

// 그룹 만들기(모달). 이름 검사는 편의용이고 최종 판정은 DB(create_group)가 한다.
export default function GroupNewScreen() {
  const s = groupStrings.create;
  const router = useRouter();
  const create = useCreateGroup();
  const [name, setName] = useState('');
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
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding" automaticOffset>
        <View style={styles.body}>
          <View style={styles.header}>
            <AppText variant="title" accessibilityRole="header">
              {s.title}
            </AppText>
            <AppButton
              variant="ghost"
              icon="close"
              label={groupStrings.common.close}
              accessibilityLabel={s.closeLabel}
              onPress={() => router.back()}
            />
          </View>
          <View style={styles.field}>
            {/* AppTextInput이 maxFontSizeMultiplier(SOC-R8)와 큰 글씨 배율을 정한다 */}
            <AppTextInput
              label={s.nameLabel}
              value={name}
              onChangeText={setName}
              placeholder={s.namePlaceholder}
              accessibilityLabel={s.nameLabel}
              accessibilityHint={s.nameHint}
              maxLength={40}
              autoCorrect={false}
              editable={!create.isPending}
            />
            <AppText variant="caption" color={lightColors.textMuted}>
              {s.nameHint}
            </AppText>
          </View>
          {error ? (
            <AppText color={lightColors.danger} accessibilityRole="alert">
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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightColors.background },
  flex: { flex: 1 },
  body: { paddingHorizontal: space.screen, paddingVertical: space.xl, gap: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  field: { gap: space.xs },
});
