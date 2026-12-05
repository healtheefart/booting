import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet } from 'react-native';

import { touch } from '@/src/lib/theme';

import type { ChatMessage } from './message-cache';
import { quoteView, type QuoteLookup, type RecordQuote } from './reply';
import { ReplyQuote } from './ReplyQuote';
import { chatStrings as s } from './strings';

jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(Composer.test.tsx와 같은 방식).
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

/** 모든 요소의 문자열 props(이름·본문이 레이블 등 어디에도 새지 않았는지 본다) */
const propsText = (node: ReactNode): string =>
  findAll(node, () => true)
    .map((el) =>
      Object.values(el.props)
        .filter((v) => typeof v === 'string')
        .join(' '),
    )
    .join(' ');

const pressables = (node: ReactNode) => findAll(node, (el) => typeof el.props.onPress === 'function');

const msg = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  group_id: 'g1',
  sender_id: 'u2',
  type: 'text',
  body: '차단한 사람의 비밀 본문',
  ref_type: null,
  ref_id: null,
  created_at: '2026-12-03T00:12:00Z',
  ...extra,
});

const rec: RecordQuote = {
  id: 'r1',
  user_id: 'u3',
  challenge_id: 'c1',
  day_key: '2026-12-03',
  captured_at: '2026-12-03T06:20:00Z',
  title: '헬스',
  thumbUrl: 'https://signed/thumb',
};

const lookup = (messages: Record<string, ChatMessage | null>, records: Record<string, RecordQuote | null> = {}) =>
  ({
    message: (id) => messages[id],
    record: (id) => records[id],
    nameOf: () => '엄마',
  }) satisfies QuoteLookup;

describe('ReplyQuote', () => {
  it('CHAT-R19: 지워졌으면 "지워진 메시지예요"/"지워진 기록이에요", 볼 수 없으면 "볼 수 없는 …"이고 눌러도 이동 없음', () => {
    const l = lookup({ gone: null }, { goneRec: null });
    const cases = [
      [quoteView({ kind: 'message', id: null }, l), '지워진 메시지예요'],
      [quoteView({ kind: 'record', id: null }, l), '지워진 기록이에요'],
      [quoteView({ kind: 'message', id: 'gone' }, l), '볼 수 없는 메시지예요'],
      [quoteView({ kind: 'record', id: 'goneRec' }, l), '볼 수 없는 기록이에요'],
    ] as const;
    for (const [view, text] of cases) {
      expect(view).toMatchObject({ text });
      const onOpen = jest.fn();
      const tree = ReplyQuote({ view, onOpen });
      expect(textOf(tree)).toContain(text);
      // 누를 수 있는 것이 없다(버튼 역할도 없음)
      expect(pressables(tree)).toHaveLength(0);
      expect(findAll(tree, (el) => el.props.accessibilityRole === 'button')).toHaveLength(0);
      expect(onOpen).not.toHaveBeenCalled();
    }
  });

  it('CHAT-R19: 차단한 사람의 메시지를 붙인 답장은 "볼 수 없는 메시지예요"이고 이름·내용이 없음', () => {
    const view = quoteView({ kind: 'message', id: 'm1' }, lookup({ m1: msg('m1', { is_blocked_sender: true }) }));
    expect(view).toEqual({ state: 'hidden', text: s.quoteHiddenMessage });
    const tree = ReplyQuote({ view, onOpen: jest.fn() });
    expect(textOf(tree)).toContain(s.quoteHiddenMessage);
    for (const leaked of ['엄마', '차단한 사람의 비밀 본문']) {
      expect(textOf(tree)).not.toContain(leaked);
      expect(propsText(tree)).not.toContain(leaked);
    }
    expect(pressables(tree)).toHaveLength(0);
  });

  it('CHAT-R19: 붙은 것은 눌러서 열고, 기록은 썸네일·이름·기본 제목·시각을 보이며 입력창 위에서는 ×로 뗌', () => {
    const onOpen = jest.fn();
    const m = quoteView({ kind: 'message', id: 'm1' }, lookup({ m1: msg('m1', { body: '밥 먹었어?' }) }));
    const mTree = ReplyQuote({ view: m, onOpen });
    const mPress = pressables(mTree)[0]!;
    expect(mPress.props.accessibilityRole).toBe('button');
    expect(mPress.props.accessibilityLabel).toBe(s.quoteMessageLabel('엄마', '밥 먹었어?'));
    (mPress.props.onPress as () => void)();
    expect(onOpen).toHaveBeenCalledWith(m);

    const r = quoteView({ kind: 'record', id: 'r1' }, lookup({}, { r1: rec }));
    const rTree = ReplyQuote({ view: r, onOpen });
    expect(findAll(rTree, (el) => el.type === Image)[0]!.props.source).toEqual({ uri: rec.thumbUrl });
    expect(textOf(rTree)).toContain('엄마');
    expect(textOf(rTree)).toContain('헬스');
    expect(textOf(rTree)).toContain('12월 3일 오후 3:20');
    // 썸네일이 없으면 자리만 비운다
    const noThumb = quoteView({ kind: 'record', id: 'r1' }, lookup({}, { r1: { ...rec, thumbUrl: null } }));
    expect(findAll(ReplyQuote({ view: noThumb, onOpen }), (el) => el.type === Image)).toHaveLength(0);

    const onClear = jest.fn();
    const composerQuote = ReplyQuote({ view: m, onClear });
    const clear = findAll(composerQuote, (el) => el.props.accessibilityLabel === s.replyClearLabel)[0]!;
    expect(clear.type).toBe(Pressable);
    expect(clear.props.accessibilityRole).toBe('button');
    const style = StyleSheet.flatten(clear.props.style as never) as { minWidth?: number; minHeight?: number };
    expect(style.minWidth ?? 0).toBeGreaterThanOrEqual(touch.min);
    expect(style.minHeight ?? 0).toBeGreaterThanOrEqual(touch.min);
    (clear.props.onPress as () => void)();
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
