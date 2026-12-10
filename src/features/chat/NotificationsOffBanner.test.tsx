import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { AppButton, AppText } from '@/components/ui';
import { MAX_TOTAL_SCALE } from '@/src/lib/font-scale';
import { lightColors } from '@/src/lib/theme';

import { NotificationsOffBanner } from './NotificationsOffBanner';
import { chatStrings as s } from './strings';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(Composer.test.tsx와 같은 방식).
let mockPermission: string = 'denied';
// OS 글꼴 배율. 기본은 jest-expo와 같은 2.0이고, #307 기본 배율 테스트에서만 1.0으로 바꾼다.
let mockFontScale = 2;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: mockFontScale }),
}));
jest.mock('@/src/lib/push', () => ({ useNotificationPermission: () => mockPermission }));
// AppText를 렌더 밖에서 불러 붙는 속성을 보려고 큰 글씨 배율(useContext)을 1로 둔다.
// OS 글씨 배율(useWindowDimensions)도 렌더 밖에서 부를 수 있게 useState·useEffect를 바꾼다(#307).
jest.mock('react', () => ({
  ...jest.requireActual<typeof import('react')>('react'),
  useContext: () => 1,
  useState: (init: unknown) => [typeof init === 'function' ? (init as () => unknown)() : init, jest.fn()],
  useEffect: () => undefined,
}));

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

function findAll(node: ReactNode, match: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, match, out);
    return out;
  }
  if (!isValidElement<Record<string, unknown> & { children?: ReactNode }>(node)) return out;
  const el = node as El;
  if (match(el)) out.push(el);
  findAll(el.props.children, match, out);
  return out;
}

describe('NotificationsOffBanner', () => {
  it('CHAT-R10: 알림 권한이 꺼져 있으면 danger 테두리 안내와 설정 버튼을 보인다', () => {
    mockPermission = 'denied';
    const tree = NotificationsOffBanner() as El;
    expect(tree.props.accessibilityRole).toBe('alert');
    const style = StyleSheet.flatten(tree.props.style as never) as { borderColor?: string; borderWidth?: number };
    expect(style.borderColor).toBe(lightColors.danger);
    expect(style.borderWidth ?? 0).toBeGreaterThan(0);
    const button = findAll(tree, (el) => el.type === AppButton)[0]!;
    expect(button.props).toMatchObject({ label: s.openSettings, accessibilityLabel: s.openSettingsLabel });
  });

  it('CHAT-R10: 알림 권한이 켜져 있으면 아무것도 그리지 않는다', () => {
    mockPermission = 'granted';
    expect(NotificationsOffBanner()).toBeNull();
  });

  it('#247: 알림 꺼짐 배너 글씨는 maxFontSizeMultiplier(useMaxFontScale)로 배율 상한을 둔다', () => {
    mockPermission = 'denied';
    const tree = NotificationsOffBanner() as El;
    const text = findAll(tree, (el) => el.type === AppText)[0]!;
    // AppText가 큰 글씨 배율로 나눈 상한(useMaxFontScale과 같은 값)을 직접 붙인다. 배율 1이면 2.0이다.
    const rendered = AppText(text.props as Parameters<typeof AppText>[0]) as El;
    expect(rendered.props.maxFontSizeMultiplier).toBe(MAX_TOTAL_SCALE);
  });

  const atOsScale = (fontScale: number) => {
    mockFontScale = fontScale;
  };

  afterEach(() => {
    mockFontScale = 2;
  });

  it('#307: 최종 글씨 배율 1.5 이상이면 아이콘·짧은 문구·[설정 열기]를 한 줄로 두고, 화면 읽기는 전체 문구를 읽는다', () => {
    mockPermission = 'denied';
    atOsScale(2);
    const tree = NotificationsOffBanner() as El;
    const style = StyleSheet.flatten(tree.props.style as never) as { flexDirection?: string };
    expect(style.flexDirection).toBe('row');
    const text = findAll(tree, (el) => el.type === AppText)[0]!;
    expect(text.props.children).toBe(s.notificationsOffShort);
    expect(text.props.numberOfLines).toBe(1);
    expect(text.props.accessibilityLabel).toBe(s.notificationsOff);
    const button = findAll(tree, (el) => el.type === AppButton)[0]!;
    expect(button.props).toMatchObject({ label: s.openSettings, accessibilityLabel: s.openSettingsLabel });
  });

  it('#307: 기본 글씨 배율에서는 전체 문구 카드를 그대로 보인다', () => {
    mockPermission = 'denied';
    atOsScale(1);
    const tree = NotificationsOffBanner() as El;
    const style = StyleSheet.flatten(tree.props.style as never) as { flexDirection?: string };
    expect(style.flexDirection ?? 'column').toBe('column');
    const text = findAll(tree, (el) => el.type === AppText)[0]!;
    expect(text.props.children).toBe(s.notificationsOff);
  });
});
