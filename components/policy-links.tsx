import * as WebBrowser from 'expo-web-browser';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { authStrings } from '@/src/features/auth';
import { PRIVACY_URL, TERMS_URL } from '@/src/lib/links';
import { lightColors, space, touch } from '@/src/lib/theme';

// 개인정보처리방침·이용약관 링크(SOC-R9, AUTH-R6). 도메인이 설정되지 않았으면 링크를 숨긴다.
const items = [
  { url: PRIVACY_URL, label: authStrings.policy.privacy, accessibilityLabel: authStrings.policy.privacyLabel },
  { url: TERMS_URL, label: authStrings.policy.terms, accessibilityLabel: authStrings.policy.termsLabel },
];

export function PolicyLinks() {
  const shown = items.filter((i): i is typeof i & { url: string } => !!i.url);
  if (shown.length === 0) return null;
  return (
    <View style={styles.row}>
      {shown.map((i) => (
        <Pressable
          key={i.url}
          accessibilityRole="link"
          accessibilityLabel={i.accessibilityLabel}
          onPress={() => void WebBrowser.openBrowserAsync(i.url)}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <AppText variant="caption" color={lightColors.textMuted} style={styles.underline}>
            {i.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: space.xl, flexWrap: 'wrap' },
  link: { minHeight: touch.min, minWidth: touch.min, justifyContent: 'center', paddingHorizontal: space.xs },
  pressed: { opacity: 0.6 },
  underline: { textDecorationLine: 'underline' },
});
