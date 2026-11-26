import * as WebBrowser from 'expo-web-browser';
import { Pressable, View } from 'react-native';
import { AppText, colors } from '@/components/ui';
import { authStrings } from '@/src/features/auth';
import { PRIVACY_URL, TERMS_URL } from '@/src/lib/links';

// 개인정보처리방침·이용약관 링크(SOC-R9, AUTH-R6). 도메인이 설정되지 않았으면 링크를 숨긴다.
const items = [
  { url: PRIVACY_URL, label: authStrings.policy.privacy, accessibilityLabel: authStrings.policy.privacyLabel },
  { url: TERMS_URL, label: authStrings.policy.terms, accessibilityLabel: authStrings.policy.termsLabel },
];

export function PolicyLinks() {
  const shown = items.filter((i): i is typeof i & { url: string } => !!i.url);
  if (shown.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 24, flexWrap: 'wrap' }}>
      {shown.map((i) => (
        <Pressable
          key={i.url}
          accessibilityRole="link"
          accessibilityLabel={i.accessibilityLabel}
          onPress={() => void WebBrowser.openBrowserAsync(i.url)}
          style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }}
        >
          <AppText size={14} color={colors.muted} style={{ textDecorationLine: 'underline' }}>
            {i.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}
