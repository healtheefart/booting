import { Tabs } from 'expo-router';
import { colors, useFontSize } from '@/components/ui';
import { groupStrings } from '@/src/features/groups';

// 하단 탭 3개: 챌린지(첫 화면) · 그룹 · 내 기록(M4에서 채운다). 탭 글자는 크게, 터치 영역은 넉넉하게.
export default function TabsLayout() {
  const t = groupStrings.tabs;
  // 큰 글씨 모드면 탭 글자도 키운다(AUTH-R6).
  const labelSize = useFontSize(15);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: labelSize, fontWeight: 'bold' },
        tabBarItemStyle: { minHeight: 56, justifyContent: 'center' },
        tabBarStyle: { minHeight: 64 },
        tabBarIconStyle: { display: 'none' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t.challenges, tabBarAccessibilityLabel: t.challengesLabel }} />
      <Tabs.Screen name="groups/index" options={{ title: t.groups, tabBarAccessibilityLabel: t.groupsLabel }} />
      <Tabs.Screen name="my-records" options={{ title: t.myRecords, tabBarAccessibilityLabel: t.myRecordsLabel }} />
    </Tabs>
  );
}
