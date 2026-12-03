import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { Icon } from '@/components/icon';
import { lightColors, touch } from '@/src/lib/theme';

import type { ChatMessage } from './message-cache';
import { formatMessageTime } from './message-time';
import { chatStrings as s } from './strings';
import { SystemMessage } from './SystemMessage';

jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(ChallengeCard.test.tsx와 같은 방식). SystemMessage는 훅이 없다.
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

// Pressable은 style을 함수({ pressed })로 받을 수 있다. 기본은 눌리지 않은 상태로 본다.
const flat = (el: El, pressed = false) => {
  const style = el.props.style as unknown;
  const resolved = typeof style === 'function' ? (style as (s: { pressed: boolean }) => unknown)({ pressed }) : style;
  return (StyleSheet.flatten(resolved as never) ?? {}) as Record<string, unknown>;
};

const msg = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'm1',
  group_id: 'g1',
  sender_id: 'u1',
  type: 'system',
  body: '민지님이 헬스를 기록했어요',
  ref_type: 'record',
  ref_id: 'r1',
  created_at: '2026-12-03T00:12:00Z',
  ...over,
});

describe('SystemMessage', () => {
  it('CHAT-R6: 기록 소식은 누르는 버튼이고 레이블·힌트·본문 문자열이 그대로', () => {
    const m = msg();
    const onOpen = jest.fn();
    const tree = SystemMessage({ message: m, onOpen }) as El;
    expect(tree.type).toBe(Pressable);
    expect(tree.props.accessibilityRole).toBe('button');
    expect(tree.props.accessibilityLabel).toBe(`${m.body}, ${formatMessageTime(m.created_at)}`);
    expect(tree.props.accessibilityHint).toBe(s.systemOpenHint);
    expect(flat(tree).minHeight as number).toBeGreaterThanOrEqual(touch.min);
    expect(textOf(tree)).toContain(m.body);
    (tree.props.onPress as () => void)();
    expect(onOpen).toHaveBeenCalled();
  });

  it('중심 1: 기록 소식 카드는 흰 면에 fill 세로 띠와 장식 아이콘이 있다', () => {
    const tree = SystemMessage({ message: msg(), onOpen: () => {} }) as El;
    expect(flat(tree).backgroundColor).toBe(lightColors.surface);
    // 누르는 동안은 다른 카드처럼 눌린 면 색으로 반응한다
    expect(flat(tree, true).backgroundColor).toBe(lightColors.surfaceMuted);
    const stripes = findAll(tree, (el) => flat(el).backgroundColor === lightColors.fill);
    expect(stripes).toHaveLength(1);
    // 띠 위에는 글자를 두지 않는다(fill 위 글자 금지)
    expect(textOf(stripes[0]!)).toBe('');
    const icons = findAll(tree, (el) => el.type === Icon);
    const names = icons.map((i) => i.props.name);
    expect(names).toEqual(expect.arrayContaining(['record', 'forward']));
    // 아이콘은 장식이라 레이블이 없다(화면 낭독기가 건너뜀)
    for (const i of icons) expect(i.props.accessibilityLabel).toBeUndefined();
    expect(findAll(tree, (el) => flat(el).backgroundColor === lightColors.accentSoft)).toHaveLength(1);
  });

  it('중심 1: 챌린지 안내 카드는 challenges 아이콘', () => {
    const tree = SystemMessage({
      message: msg({ ref_type: 'challenge', body: '새 챌린지가 생겼어요' }),
      onOpen: () => {},
    });
    const names = findAll(tree, (el) => el.type === Icon).map((i) => i.props.name);
    expect(names).toContain('challenges');
  });

  it('CHAT-R6: 열 수 없는 안내는 버튼이 아닌 가운데 알약', () => {
    const m = msg({ ref_type: null, ref_id: null, body: '민지님이 들어왔어요' });
    const tree = SystemMessage({ message: m, onOpen: () => {} }) as El;
    expect(tree.type).not.toBe(Pressable);
    expect(findAll(tree, (el) => el.type === Pressable)).toHaveLength(0);
    expect(findAll(tree, (el) => el.props.accessibilityRole === 'button')).toHaveLength(0);
    expect(tree.props.accessibilityLabel).toBe(`${m.body}, ${formatMessageTime(m.created_at)}`);
    expect(textOf(tree)).toContain(m.body);
    const pill = findAll(tree, (el) => flat(el).backgroundColor === lightColors.surfaceMuted);
    expect(pill).toHaveLength(1);
    expect(flat(pill[0]!).borderRadius).toBeDefined();
  });
});
