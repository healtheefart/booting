import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { AppButton } from '@/components/ui';
import { lightColors } from '@/src/lib/theme';

import { NotificationsOffBanner } from './NotificationsOffBanner';
import { chatStrings as s } from './strings';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(Composer.test.tsx와 같은 방식).
let mockPermission: string = 'denied';
jest.mock('@/src/lib/push', () => ({ useNotificationPermission: () => mockPermission }));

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
});
