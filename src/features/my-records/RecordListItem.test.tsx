import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Image, StyleSheet } from 'react-native';

import { AppText } from '@/components/ui';
import { lightColors } from '@/src/lib/theme';

import { DayStrip, RecordListItem } from './RecordListItem';
import type { DayStripView, ListRowView } from './view';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다. 썸네일 띠(DayStrip)는 훅이 없어 함수로 펼친다.
type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

function findAll(node: ReactNode, match: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, match, out);
    return out;
  }
  if (!isValidElement<Record<string, unknown> & { children?: ReactNode }>(node)) return out;
  const el = node as El;
  if (el.type === DayStrip) {
    return findAll(DayStrip(el.props as Parameters<typeof DayStrip>[0]), match, out);
  }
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

const view: ListRowView = {
  key: 'r1',
  title: '아침 산책',
  groupName: '우리 가족',
  dateLabel: '11월 25일',
  line: '08:12',
  thumbUrl: 'https://s/r1',
  uploading: false,
  a11y: '아침 산책, 우리 가족, 11월 25일 08:12',
  deleteTarget: { recordId: 'r1', challengeId: 'c1' },
};

const strip: DayStripView = {
  key: 'strip-2026-11-25',
  title: '11월 25일',
  thumbs: [
    { key: 'pending-j1', url: null, uploading: true },
    { key: 'r1', url: 'https://s/r1', uploading: false },
    { key: 'r2', url: null, uploading: false },
  ],
  moreLabel: '+2',
};

const bg = (el: El) =>
  ((StyleSheet.flatten(el.props.style as never) ?? {}) as { backgroundColor?: string }).backgroundColor;

describe('RecordListItem', () => {
  test('SOC-R8: 큰 글씨에서도 제목·그룹 이름·날짜 줄을 줄 수로 자르지 않음', () => {
    const tree = RecordListItem({ view, strip: null });
    const texts = findAll(tree, (el) => el.type === AppText);
    expect(texts.map((el) => textOf(el.props.children))).toEqual(expect.arrayContaining([view.title, view.groupName]));
    for (const el of texts) expect(el.props.numberOfLines).toBeUndefined();
  });

  it('디자인: 썸네일 띠는 날짜 제목만 머리글로 읽고, 썸네일·+N은 장식으로 숨김', () => {
    const tree = RecordListItem({ view, strip });
    const header = findAll(tree, (el) => el.props.accessibilityRole === 'header');
    expect(header).toHaveLength(1);
    expect(textOf(header[0]?.props.children)).toBe('11월 25일');

    const hidden = findAll(tree, (el) => el.props.importantForAccessibility === 'no-hide-descendants');
    expect(hidden).toHaveLength(1);
    expect(hidden[0]?.props.accessibilityElementsHidden).toBe(true);
    const row = hidden[0]?.props.children;
    // 서명 URL이 있는 클립은 썸네일, 없으면 fill 칸, 올리는 중이면 track 칸
    expect(findAll(row, (el) => el.type === Image).map((el) => (el.props.source as { uri: string }).uri)).toEqual([
      'https://s/r1',
    ]);
    const blocks = findAll(row, (el) => el.type !== Image && bg(el) !== undefined).map(bg);
    expect(blocks).toEqual([lightColors.track, lightColors.fill]);
    expect(findAll(row, (el) => el.type === AppText).map((el) => textOf(el.props.children))).toEqual(['+2']);
  });

  it('MY-R2: 행은 접근성 요소 하나이고 레이블에 서명 URL이 들어가지 않으며, 띠가 없으면 그리지 않음', () => {
    const tree = RecordListItem({ view, strip: null, onLongPress: () => {}, longPressLabel: '기록 지우기' });
    const labelled = findAll(tree, (el) => el.props.accessible === true);
    expect(labelled).toHaveLength(1);
    expect(labelled[0]?.props.accessibilityLabel).toBe(view.a11y);
    expect(String(labelled[0]?.props.accessibilityLabel)).not.toContain('https://');
    expect(labelled[0]?.props.accessibilityActions).toEqual([{ name: 'longpress', label: '기록 지우기' }]);
    expect(findAll(tree, (el) => el.props.accessibilityRole === 'header')).toEqual([]);
  });
});
