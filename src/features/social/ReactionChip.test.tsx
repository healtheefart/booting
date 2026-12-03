import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui';
import { lightColors, touch } from '@/src/lib/theme';

import { CommentLine } from './CommentSheet';
import { ReactionChip, SocialChip } from './ReactionChip';
import { reportStrings } from './report/strings';
import { socialStrings as s } from './strings';

// 렌더러 없이 훅이 없는 모양 조각을 직접 불러 요소 트리만 본다(NudgeButton.test.tsx와 같은 방식).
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

const textOf = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
};

type Box = { minWidth?: number; minHeight?: number; backgroundColor?: string; borderColor?: string };
const box = (el: El | undefined) => (StyleSheet.flatten(el?.props.style as never) ?? {}) as Box;

describe('ReactionChip', () => {
  it('SOC-R1: 리액션 칩은 버튼 역할·레이블·선택 상태가 있고 터치 영역이 44pt 이상', () => {
    const label = s.reactionLabel('좋아요', 2, true);
    const onPress = jest.fn();
    for (const size of ['small', 'regular', 'large'] as const) {
      const el = ReactionChip({ emoji: '👍', count: 2, mine: true, accessibilityLabel: label, size, onPress }) as El;
      expect(el.type).toBe(Pressable);
      expect(el.props.accessibilityRole).toBe('button');
      expect(el.props.accessibilityLabel).toBe(label);
      expect(el.props.accessibilityState).toEqual({ selected: true });
      expect(box(el).minWidth).toBeGreaterThanOrEqual(touch.min);
      expect(box(el).minHeight).toBeGreaterThanOrEqual(touch.min);
      expect(el.props.onPress).toBe(onPress);
    }
  });

  it('SOC-R1: 내가 누른 칩은 accentSoft 면·accent 테두리, 아니면 면 색만이고 개수 0은 숫자를 숨김', () => {
    const mine = ReactionChip({ emoji: '👍', count: 3, mine: true, accessibilityLabel: 'a', onPress: () => {} }) as El;
    expect(box(mine)).toMatchObject({ backgroundColor: lightColors.accentSoft, borderColor: lightColors.accent });
    const counts = findAll(mine, (el) => el.type === AppText).map((el) => textOf(el.props.children));
    expect(counts).toEqual(['👍', '3']);

    const other = ReactionChip({
      emoji: '👍',
      count: 0,
      mine: false,
      accessibilityLabel: 'a',
      onPress: () => {},
    }) as El;
    expect(other.props.accessibilityState).toEqual({ selected: false });
    expect(box(other)).toMatchObject({ backgroundColor: lightColors.surfaceMuted, borderColor: 'transparent' });
    expect(findAll(other, (el) => el.type === AppText).map((el) => textOf(el.props.children))).toEqual(['👍']);
  });

  it('SOC-R2: 글자 칩은 버튼 역할·레이블이 있고 아이콘은 장식', () => {
    const el = SocialChip({
      icon: 'chat',
      label: s.commentChip(4),
      accessibilityLabel: s.commentChipLabel(4),
      onPress: () => {},
    }) as El;
    expect(el.props.accessibilityRole).toBe('button');
    expect(el.props.accessibilityLabel).toBe(s.commentChipLabel(4));
    expect(box(el).minHeight).toBeGreaterThanOrEqual(touch.min);
    const icons = findAll(el, (c) => c.type === Icon);
    expect(icons).toHaveLength(1);
    expect(icons[0]?.props.accessibilityLabel).toBeUndefined();
  });
});

describe('CommentLine', () => {
  const base = { id: 'c1', body: '잘했어', createdAt: '2026-11-25T00:00:00Z', authorDeleted: false };

  it('SOC-R2: 내 댓글은 [삭제] 버튼(레이블·44pt)이 있고, 누르면 확인을 여는 onDelete만 부름', () => {
    const onDelete = jest.fn();
    const onMenu = jest.fn();
    const tree = CommentLine({
      item: { ...base, userId: 'me', nickname: '나' },
      me: 'me',
      onDelete,
      onMenu,
    }) as El;
    // 내 댓글은 신고 메뉴가 없다
    expect(tree.props.accessible).toBe(false);
    expect(tree.props.onLongPress).toBeUndefined();
    const buttons = findAll(tree, (el) => el.props.accessibilityRole === 'button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.props.accessibilityLabel).toBe(s.deleteLabel);
    expect(box(buttons[0]).minWidth).toBeGreaterThanOrEqual(touch.min);
    expect(box(buttons[0]).minHeight).toBeGreaterThanOrEqual(touch.min);
    (buttons[0]?.props.onPress as () => void)();
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onMenu).not.toHaveBeenCalled();
  });

  it('SOC-R5: 남의 댓글은 [삭제]가 없고 길게 누르기·접근성 동작으로 신고 메뉴를 엶', () => {
    const onMenu = jest.fn();
    const tree = CommentLine({
      item: { ...base, userId: 'other', nickname: '민지' },
      me: 'me',
      onDelete: () => {},
      onMenu,
    }) as El;
    expect(tree.props.accessible).toBe(true);
    expect(tree.props.accessibilityActions).toEqual([{ name: 'menu', label: reportStrings.report }]);
    expect(findAll(tree, (el) => el.props.accessibilityRole === 'button')).toEqual([]);
    (tree.props.onLongPress as () => void)();
    (tree.props.onAccessibilityAction as () => void)();
    expect(onMenu).toHaveBeenCalledTimes(2);
  });
});
