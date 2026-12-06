import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { FlatList } from 'react-native';

import { BlockedMessageRow, ContentActionsSheet } from '@/src/features/social';
import { lightColors } from '@/src/lib/theme';

import { Composer } from './Composer';
import { MessageBubble } from './MessageBubble';
import { quoteView } from './reply';
import { ReplyQuote } from './ReplyQuote';
import { chatStrings as s } from './strings';

import type { ChatMessage } from './message-cache';
import { MessageList } from './MessageList';

jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(ChallengeCard.test.tsx와 같은 방식).
// mockStates에 값을 넣으면 그 순서대로 useState 처음 값 대신 돌려준다(열린 메뉴 등).
const mockStates: unknown[] = [];
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (init: unknown) => [
      mockStates.length > 0 ? mockStates.shift() : typeof init === 'function' ? (init as () => unknown)() : init,
      jest.fn(),
    ],
    useEffect: () => undefined,
    useRef: (v: unknown) => ({ current: v }),
    // Composer의 큰 글씨 배율·AppButton 눌림 반응 훅을 렌더 밖에서 부를 수 있게 한다
    useContext: () => 1,
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
  };
});
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => ({}),
}));
jest.mock('@/src/features/social', () => ({
  ...jest.requireActual('@/src/features/social'),
  useMessageSocial: () => ({ data: undefined }),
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

const textOf = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
};

/** 접힌 행 밖에 그려지는 모든 요소의 props 문자열(본문이 레이블 등 어디에도 새지 않았는지 본다) */
const propsText = (node: ReactNode): string =>
  findAll(node, () => true)
    .map((el) =>
      Object.values(el.props)
        .filter((v) => typeof v === 'string')
        .join(' '),
    )
    .join(' ');

const base = { group_id: 'g1', ref_type: null, ref_id: null, created_at: '2026-12-03T00:12:00Z' };
const blockedText: ChatMessage = {
  ...base,
  id: 'm1',
  sender_id: 'blocked-user',
  type: 'text',
  body: '차단한 사람의 비밀 본문',
  is_blocked_sender: true,
};
const blockedSystem: ChatMessage = {
  ...base,
  id: 'm2',
  sender_id: 'blocked-user',
  type: 'system',
  body: '차단한 사람이 헬스를 기록했어요',
  ref_type: 'record',
  ref_id: 'r1',
  is_blocked_sender: true,
};

const list = (messages: ChatMessage[], extra: Partial<Parameters<typeof MessageList>[0]> = {}) =>
  MessageList({
    groupId: 'g1',
    messages,
    myId: 'me',
    nameOf: () => '이름',
    loadingOlder: false,
    onLoadOlder: () => {},
    onResend: () => {},
    onRemove: () => {},
    onOpenSystem: () => {},
    active: true,
    onReply: () => {},
    ...extra,
  });

describe('MessageList', () => {
  it('SOC-R12: 차단한 사람의 메시지는 본문 없이 접힌 행으로 그림', () => {
    const tree = list([blockedText, blockedSystem]);
    const flatList = findAll(tree, (el) => el.type === FlatList)[0]!;
    // 채팅 목록은 역순 가상화 리스트 그대로(QUALITY 5장)
    expect(flatList.props.inverted).toBe(true);
    const renderItem = flatList.props.renderItem as (info: { item: ChatMessage; index: number }) => ReactNode;
    for (const [index, item] of [blockedText, blockedSystem].entries()) {
      const row = renderItem({ item, index });
      expect(findAll(row, (el) => el.type === BlockedMessageRow)).toHaveLength(1);
      expect(textOf(row)).not.toContain(item.body!);
      expect(propsText(row)).not.toContain(item.body!);
    }
  });

  it('CHAT-R19: 메뉴에서 답장을 고르면 입력창 위에 원래 메시지가 붙고 ×로 뗌', () => {
    const mineMsg: ChatMessage = { ...base, id: 'm5', sender_id: 'me', type: 'text', body: '내가 쓴 말' };
    const onReply = jest.fn();
    // 내 메시지도 길게 누르면 메뉴가 열린다
    const tree = list([mineMsg], { onReply });
    const flatList = findAll(tree, (el) => el.type === FlatList)[0]!;
    const renderItem = flatList.props.renderItem as (info: { item: ChatMessage; index: number }) => ReactNode;
    const bubble = findAll(renderItem({ item: mineMsg, index: 0 }), (el) => el.type === MessageBubble)[0]!;
    const actions = bubble.props.socialActions as { onLongPress?: () => void; onMenu?: () => void };
    expect(typeof actions.onLongPress).toBe('function');
    // 내 메시지에는 신고·차단 동작이 없다
    expect(actions.onMenu).toBeUndefined();

    // 메뉴가 열린 상태: [답장]만(작성자·신고 없음, 제목 없음)
    mockStates.push(null, { messageId: 'm5', userId: null, name: '', report: false });
    const opened = list([mineMsg], { onReply });
    const sheet = findAll(opened, (el) => el.type === ContentActionsSheet)[0]!;
    expect(sheet.props).toMatchObject({ userId: null, name: '', report: undefined });
    (sheet.props.onReply as () => void)();
    expect(onReply).toHaveBeenCalledWith({ kind: 'message', id: 'm5' });

    // 입력창 위에 붙고 ×로 뗀다
    const onClear = jest.fn();
    const quote = (
      <ReplyQuote
        view={quoteView(
          { kind: 'message', id: 'm5' },
          { message: () => mineMsg, record: () => undefined, nameOf: () => '나' },
        )}
        onClear={onClear}
      />
    );
    const composer = Composer({ onSend: () => true, onPickPhoto: () => {}, reply: quote });
    const attached = findAll(composer, (el) => el.type === ReplyQuote)[0]!;
    const rendered = ReplyQuote(attached.props as Parameters<typeof ReplyQuote>[0]);
    expect(textOf(rendered)).toContain('내가 쓴 말');
    const clear = findAll(rendered, (el) => el.props.accessibilityLabel === s.replyClearLabel)[0]!;
    (clear.props.onPress as () => void)();
    expect(onClear).toHaveBeenCalledTimes(1);
    // 붙은 것이 없으면 입력창 위에 아무것도 없다
    expect(
      findAll(Composer({ onSend: () => true, onPickPhoto: () => {} }), (el) => el.type === ReplyQuote),
    ).toHaveLength(0);
  });

  it('CHAT-R19: 답장 말풍선 위에 붙은 것을 그리고, 찾은 메시지 행을 강조하며 먼 행 스크롤 실패를 처리함', () => {
    const reply: ChatMessage = {
      ...base,
      id: 'm6',
      sender_id: 'u2',
      type: 'text',
      body: '나도!',
      reply_kind: 'message',
      reply_to_message_id: 'm5',
    };
    const renderQuote = jest.fn((m: ChatMessage) =>
      m.reply_kind ? <ReplyQuote view={{ state: 'loading', text: s.quoteLoading }} /> : null,
    );
    const tree = list([reply], { renderQuote, highlightId: 'm6', jumpTo: { id: 'm6', seq: 1 } });
    const flatList = findAll(tree, (el) => el.type === FlatList)[0]!;
    expect(typeof flatList.props.onScrollToIndexFailed).toBe('function');
    const renderItem = flatList.props.renderItem as (info: { item: ChatMessage; index: number }) => ReactNode;
    const row = renderItem({ item: reply, index: 0 }) as ReactElement<{ style: unknown }>;
    expect(findAll(row, (el) => el.type === MessageBubble)[0]!.props.quote).toBeTruthy();
    const flat = (row.props.style as unknown[]).filter(Boolean) as { backgroundColor?: string }[];
    expect(flat.some((st) => st.backgroundColor === lightColors.accentSoft)).toBe(true);
  });
});
