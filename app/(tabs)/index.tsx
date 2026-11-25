import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton, AppText, colors } from '@/components/ui';
import { authStrings } from '@/src/features/auth';

// 임시 첫 화면. Task 15에서 하단 탭(챌린지 탭 등)으로 바꾼다. 지금은 설정 모달로 가는 길만 둔다.
export default function HomePlaceholder() {
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1, padding: 24, gap: 16, justifyContent: 'center' }}>
        <AppText size={24} weight="bold">
          {authStrings.home.title}
        </AppText>
        <AppButton
          label={authStrings.home.settings}
          accessibilityLabel={authStrings.home.settingsLabel}
          onPress={() => router.push('/settings')}
        />
      </View>
    </SafeAreaView>
  );
}
