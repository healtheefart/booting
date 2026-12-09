import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';

import TabsLayout from '@/app/(tabs)/_layout';

// 하단 탭 모양을 바꿔도 탭 라우트 이름·순서는 그대로여야 한다(로그인 판정은 루트 Stack.Protected가 맡음).
// 렌더러 없이 레이아웃 함수를 직접 불러 Tabs.Screen 목록만 본다.
jest.mock('expo-router', () => {
  const Tabs = Object.assign(() => null, { Screen: () => null });
  return { Tabs };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
}));
jest.mock('@/src/features/groups', () => ({
  groupStrings: jest.requireActual<typeof import('@/src/features/groups/strings')>('@/src/features/groups/strings')
    .groupStrings,
}));
jest.mock('@/components/ui', () => {
  const actual = jest.requireActual<typeof import('@/components/ui')>('@/components/ui');
  return { ...actual, useFontSize: (n: number) => n, useMaxFontScale: () => 2 };
});

type El = ReactElement<Record<string, unknown> & { children?: ReactNode; name?: string }>;

describe('tab routes', () => {
  it('M10: 탭 라우트 이름과 순서는 index·groups/index·my-records 그대로', () => {
    const tree = TabsLayout() as El;
    const names = Children.toArray(tree.props.children)
      .filter((c): c is El => isValidElement(c))
      .map((c) => c.props.name);
    expect(names).toEqual(['index', 'groups/index', 'my-records']);
  });
});
