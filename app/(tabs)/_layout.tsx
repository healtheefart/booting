import { Tabs } from 'expo-router';
import { StyleSheet, useWindowDimensions, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '@/components/icon';
import { AppText, useFontSize, useMaxFontScale } from '@/components/ui';
import { groupStrings } from '@/src/features/groups';
import { control, lightColors, space, touch } from '@/src/lib/theme';

// 하단 탭 3개: 챌린지(첫 화면) · 그룹 · 내 기록. 탭 글자는 크게, 터치 영역은 넉넉하게.
// 아이콘은 장식이고(선택된 탭은 채운 모양), 탭은 기존 접근성 레이블로 읽힌다.

const LABEL_SIZE = 15;

function tabIcon(name: IconName) {
  return function TabIcon({ focused, color }: { focused: boolean; color: ColorValue }) {
    return <Icon name={name} filled={focused} color={String(color)} />;
  };
}

// 렌더마다 새 컴포넌트를 만들면 아이콘이 다시 마운트되므로 한 번만 만든다.
const ChallengesIcon = tabIcon('challenges');
const GroupsIcon = tabIcon('groups');
const MyRecordsIcon = tabIcon('myRecords');

export default function TabsLayout() {
  const t = groupStrings.tabs;
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  // 탭 바 높이는 라이브러리 기본(49)으로 고정되므로, 아이콘과 큰 글씨 배율·OS 배율(상한까지)을 반영한 라벨이 들어가게 직접 정한다.
  const labelPx = useFontSize(LABEL_SIZE) * Math.min(fontScale, useMaxFontScale());
  const contentHeight = Math.max(
    control.buttonHeight + space.sm,
    space.sm * 2 + control.iconSize + space.xs + Math.ceil(labelPx * 1.4),
  );
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: lightColors.accent,
        tabBarInactiveTintColor: lightColors.textMuted,
        // 탭 글자도 AppText로 그려 큰 글씨 모드 배율과 OS 배율 상한을 적용한다(AUTH-R6, SOC-R8).
        tabBarLabel: ({ children, color }) => (
          <AppText size={LABEL_SIZE} weight="bold" color={String(color)} numberOfLines={1}>
            {children}
          </AppText>
        ),
        tabBarItemStyle: { minHeight: touch.min, paddingVertical: space.sm, justifyContent: 'center' },
        tabBarStyle: {
          height: contentHeight + insets.bottom,
          backgroundColor: lightColors.surface,
          borderTopColor: lightColors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t.challenges,
          tabBarAccessibilityLabel: t.challengesLabel,
          tabBarIcon: ChallengesIcon,
        }}
      />
      <Tabs.Screen
        name="groups/index"
        options={{ title: t.groups, tabBarAccessibilityLabel: t.groupsLabel, tabBarIcon: GroupsIcon }}
      />
      <Tabs.Screen
        name="my-records"
        options={{
          title: t.myRecords,
          tabBarAccessibilityLabel: t.myRecordsLabel,
          tabBarIcon: MyRecordsIcon,
        }}
      />
    </Tabs>
  );
}
