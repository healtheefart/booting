import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { touch } from '@/src/lib/theme';

import { CommentLine } from './CommentSheet';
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

type Box = { minWidth?: number; minHeight?: number };
const box = (el: El | undefined) => (StyleSheet.flatten(el?.props.style as never) ?? {}) as Box;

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
