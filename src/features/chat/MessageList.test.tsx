import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { FlatList } from 'react-native';

import { BlockedMessageRow } from '@/src/features/social';

import type { ChatMessage } from './message-cache';
import { MessageList } from './MessageList';

jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(ChallengeCard.test.tsx와 같은 방식).
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (init: unknown) => [typeof init === 'function' ? (init as () => unknown)() : init, jest.fn()],
    useEffect: () => undefined,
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

const list = (messages: ChatMessage[]) =>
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
});
