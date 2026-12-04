import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Pressable } from 'react-native';

import { AppText, SwitchRow } from '@/components/ui';

import { SmallButton, ToggleRow } from './form-parts';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다.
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

describe('마법사 조각 터치 영역(#246)', () => {
  it('ToggleRow는 행 전체를 누르는 SwitchRow를 쓴다', () => {
    const tree = ToggleRow({ label: '랭킹', accessibilityLabel: '랭킹', value: false, onValueChange: () => {} }) as El;
    expect(tree.type).toBe(SwitchRow);
  });

  it('기호 버튼(-, +)은 글씨 단계 title 크기로 그린다', () => {
    const tree = SmallButton({ label: '+', accessibilityLabel: '하루 늘리기', onPress: () => {}, symbol: true }) as El;
    expect(tree.type).toBe(Pressable);
    expect(find(tree.props.children, AppText)?.props.variant).toBe('title');
  });

  it('일반 작은 버튼은 그대로 label 크기다', () => {
    const tree = SmallButton({ label: '위로', accessibilityLabel: '위로', onPress: () => {} }) as El;
    expect(find(tree.props.children, AppText)?.props.variant).toBe('label');
  });
});
