import { Tabs } from 'expo-router';
import { StyleSheet, View, useWindowDimensions, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '@/components/icon';
import { PressScale } from '@/components/motion';
import { AppText, useFontSize, useMaxFontScale } from '@/components/ui';
import { groupStrings } from '@/src/features/groups';
import {
  TAB_BAR_BOTTOM_GAP,
  TAB_BAR_PILL_PADDING,
  TAB_BAR_TOP_GAP,
  TAB_ITEM_PADDING,
  tabBarHeight,
} from '@/src/lib/tab-bar-height';
import { control, lightColors, radius, shadow, space, touch } from '@/src/lib/theme';

// 하단 탭 3개: 챌린지(첫 화면) · 그룹 · 내 기록. 화면 아래 떠 있는 알약 모양이고(ADR-0041),
// 3개 탭 모두 아이콘과 글자를 보인다(전 연령). 고른 탭은 accent 면에 onAccent 글자.
// 아이콘은 장식이고(선택된 탭은 채운 모양), 탭은 기존 접근성 레이블로 읽힌다.
// 탭 바는 화면 자리를 차지하므로(겹쳐 띄우지 않음) 탭 화면 목록 끝이 알약에 가려지지 않는다.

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

// 알약 바깥(화면 바탕과 같은 색) 위에 흰 알약을 그린다. 모서리는 높이의 절반(pill). 탭 칸은 그 위에 놓인다.
function PillBackground({ bottom, side }: { bottom: number; side: number }) {
  return (
    <View style={styles.backdrop}>
      <View style={[styles.pill, { bottom, left: space.xl + side, right: space.xl + side }]} />
    </View>
  );
}

export default function TabsLayout() {
  const t = groupStrings.tabs;
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  // 아이콘과 큰 글씨 배율·OS 배율(상한까지)을 반영한 라벨이 들어가게 높이를 직접 정한다(라이브러리 기본은 49 고정).
  const labelPx = useFontSize(LABEL_SIZE) * Math.min(fontScale, useMaxFontScale());
  const size = { labelPx, iconSize: control.iconSize };
  const bottom = insets.bottom + TAB_BAR_BOTTOM_GAP;
  const side = Math.max(insets.left, insets.right);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: lightColors.onAccent,
        tabBarInactiveTintColor: lightColors.textMuted,
        tabBarActiveBackgroundColor: lightColors.accent,
        // 탭 글자도 AppText로 그려 큰 글씨 모드 배율과 OS 배율 상한을 적용한다(AUTH-R6, SOC-R8).
        tabBarLabel: ({ children, color }) => (
          <AppText size={LABEL_SIZE} weight="bold" color={String(color)} numberOfLines={1}>
            {children}
          </AppText>
        ),
        // 기본 탭 칸은 내용을 위로 붙이므로, 가운데 정렬한 누름 칸을 쓴다(역할·선택 상태·레이블은 그대로 받음).
        tabBarButton: ({
          href: _href,
          pressColor: _pc,
          pressOpacity: _po,
          hoverEffect: _he,
          ref: _ref,
          style,
          onPress,
          children,
          ...rest
        }) => (
          <PressScale {...rest} onPress={onPress} style={[style, styles.tabButton]}>
            {children}
          </PressScale>
        ),
        tabBarItemStyle: { minHeight: touch.min },
        // 라이브러리 아이콘 칸(28)을 아이콘 크기에 맞춰 높이 계산(tabBarHeight)과 같게 한다.
        tabBarIconStyle: { width: control.iconSize, height: control.iconSize },
        tabBarBackground: () => <PillBackground bottom={bottom} side={side} />,
        tabBarStyle: {
          height: tabBarHeight({ ...size, bottomInset: insets.bottom }),
          paddingTop: TAB_BAR_TOP_GAP + TAB_BAR_PILL_PADDING,
          paddingBottom: bottom + TAB_BAR_PILL_PADDING,
          paddingHorizontal: space.xl + TAB_BAR_PILL_PADDING + side,
          backgroundColor: lightColors.background,
          borderTopWidth: 0,
          elevation: 0,
          shadowOpacity: 0,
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

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: lightColors.background },
  pill: {
    position: 'absolute',
    top: TAB_BAR_TOP_GAP,
    borderRadius: radius.pill,
    backgroundColor: lightColors.surface,
    ...shadow.raised,
  },
  tabButton: {
    flex: 1,
    // 가로 화면·태블릿에서도 아이콘 아래 글자로 둔다.
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: TAB_ITEM_PADDING,
    paddingHorizontal: space.xs,
    borderRadius: radius.pill,
  },
});
