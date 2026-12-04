import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch } from 'react-native';

import { touch } from '@/src/lib/theme';

import { SwitchRow } from './ui';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(clip-caption.test.tsx와 같은 방식).
type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

function find(node: ReactNode, type: unknown): El | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child, type);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  if (node.type === type) return node as El;
  return find(node.props.children, type);
}

function row(props: Partial<Parameters<typeof SwitchRow>[0]> = {}) {
  const onValueChange = jest.fn();
  const tree = SwitchRow({
    label: '큰 글씨',
    accessibilityLabel: '큰 글씨',
    value: false,
    onValueChange,
    ...props,
  }) as El;
  return { tree, onValueChange };
}

describe('SwitchRow(#246 스위치 행 전체가 누르는 칸)', () => {
  it('행 전체가 스위치 역할의 누르는 칸이고 높이가 44pt 이상이다', () => {
    const { tree } = row({ value: true });
    expect(tree.type).toBe(Pressable);
    expect(tree.props.accessibilityRole).toBe('switch');
    expect(tree.props.accessibilityLabel).toBe('큰 글씨');
    expect(tree.props.accessibilityState).toEqual({ checked: true, disabled: false });
    const style = StyleSheet.flatten(tree.props.style as never) as { minHeight?: number };
    expect(style.minHeight).toBeGreaterThanOrEqual(touch.min);
  });

  it('행을 누르면 값이 반대로 바뀐다', () => {
    const off = row({ value: false });
    (off.tree.props.onPress as () => void)();
    expect(off.onValueChange).toHaveBeenCalledWith(true);
    const on = row({ value: true });
    (on.tree.props.onPress as () => void)();
    expect(on.onValueChange).toHaveBeenCalledWith(false);
  });

  it('막혀 있으면 행도 눌리지 않는다', () => {
    const { tree } = row({ disabled: true });
    expect(tree.props.disabled).toBe(true);
    expect(tree.props.accessibilityState).toEqual({ checked: false, disabled: true });
  });

  it('안의 스위치는 화면 읽기에서 행과 겹쳐 두 번 읽히지 않는다', () => {
    const { tree } = row({ value: true });
    const sw = find(tree.props.children, Switch);
    expect(sw).not.toBeNull();
    expect(sw?.props.value).toBe(true);
    expect(sw?.props.accessible).toBe(false);
    expect(sw?.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});
