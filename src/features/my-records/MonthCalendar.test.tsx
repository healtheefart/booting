import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { Icon } from '@/components/icon';
import { touch } from '@/src/lib/theme';

import { MonthCalendar } from './MonthCalendar';
import type { MonthCells } from './pending';
import { strings } from './strings';
import { dayCellView } from './view';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(RecordListItem.test.tsx와 같은 방식).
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

const size = (el: El | undefined) =>
  (StyleSheet.flatten(el?.props.style as never) ?? {}) as { minWidth?: number; minHeight?: number };

const cells: MonthCells = {
  '2026-11-05': { items: [{ challengeId: 'c1', icon: null, pending: false, count: 1 }] },
  '2026-11-25': { items: [{ challengeId: 'c2', icon: null, pending: true, count: 1 }] },
};

function render(onPrev = jest.fn(), onNext = jest.fn(), onDayPress = jest.fn()) {
  return MonthCalendar({
    month: '2026-11',
    cells,
    fillLevels: { '2026-11-05': 3, '2026-11-25': 1 },
    today: '2026-11-25',
    selectedDay: '2026-11-05',
    onPrev,
    onNext,
    onDayPress,
  });
}

describe('MonthCalendar', () => {
  it('MY-R3: 달 넘기기는 아이콘 버튼이고 레이블·역할·44pt가 있으며 아이콘은 장식', () => {
    const onPrev = jest.fn();
    const onNext = jest.fn();
    const tree = render(onPrev, onNext);
    const prev = findAll(tree, (el) => el.props.accessibilityLabel === strings.prevMonthLabel);
    const next = findAll(tree, (el) => el.props.accessibilityLabel === strings.nextMonthLabel);
    expect(prev).toHaveLength(1);
    expect(next).toHaveLength(1);
    for (const [button, handler] of [
      [prev[0], onPrev],
      [next[0], onNext],
    ] as const) {
      expect(button?.props.accessibilityRole).toBe('button');
      expect(size(button).minWidth).toBeGreaterThanOrEqual(touch.min);
      expect(size(button).minHeight).toBeGreaterThanOrEqual(touch.min);
      expect(button?.props.onPress).toBe(handler);
      const icons = findAll(button?.props.children, (el) => el.type === Icon);
      expect(icons).toHaveLength(1);
      expect(icons[0]?.props.accessibilityLabel).toBeUndefined();
    }
  });

  it('MY-R3: 날짜 칸은 버튼 역할·날짜 레이블·선택 상태가 있고 높이 44pt 이상, 요일 머리는 숨김', () => {
    const onDayPress = jest.fn();
    const tree = render(jest.fn(), jest.fn(), onDayPress);
    const days = findAll(tree, (el) => el.props.accessibilityRole === 'button').filter(
      (el) =>
        el.props.accessibilityLabel !== strings.prevMonthLabel &&
        el.props.accessibilityLabel !== strings.nextMonthLabel,
    );
    expect(days).toHaveLength(30); // 11월은 30일
    for (const day of days) {
      expect(size(day).minHeight).toBeGreaterThanOrEqual(touch.min);
      expect(typeof day.props.accessibilityLabel).toBe('string');
    }

    const fifth = days.find((el) => el.key === '2026-11-05');
    expect(fifth?.props.accessibilityLabel).toBe(
      dayCellView('2026-11-05', cells['2026-11-05'], '2026-11-25', '2026-11-05').a11y,
    );
    expect(fifth?.props.accessibilityState).toEqual({ selected: true, disabled: false });
    (fifth?.props.onPress as () => void)();
    expect(onDayPress).toHaveBeenCalledWith('2026-11-05', true);

    const empty = days.find((el) => el.key === '2026-11-06');
    expect(empty?.props.accessibilityState).toEqual({ selected: false, disabled: true });

    const hidden = findAll(tree, (el) => el.props.importantForAccessibility === 'no-hide-descendants');
    expect(hidden).toHaveLength(1);
    expect(hidden[0]?.props.accessibilityElementsHidden).toBe(true);
  });
});
