import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { FlatList } from 'react-native';

import { SkeletonList } from '@/components/state';
import { AppButton, ListRow } from '@/components/ui';

import { CareList } from './CareList';
import { careStatusLabel, formatCareMessage } from './format';
import { careStrings } from './strings';
import type { CareListRow } from './types';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(chat/Composer.test.tsx와 같은 방식).
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (init: unknown) => [typeof init === 'function' ? (init as () => unknown)() : init, jest.fn()],
    useEffect: () => undefined,
    useContext: () => 1,
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
  };
});

let mockList: { isPending: boolean; isError: boolean; data?: CareListRow[]; refetch: jest.Mock };
jest.mock('./hooks', () => ({ useCareList: () => mockList }));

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

const s = careStrings.list;
const row: CareListRow = {
  reminder_id: 'r1',
  role: 'sent',
  sender_id: 'me',
  receiver_id: 'm',
  sender_nickname: '아들',
  receiver_nickname: '엄마',
  message: '약 드세요',
  emoji: null,
  repeat_interval_min: 10,
  max_repeats: 3,
  sent_count: 1,
  status: 'sending',
  created_at: '2026-11-27T01:00:00Z',
  acknowledged_at: null,
};

describe('CareList', () => {
  it('CARE-R7: 목록 항목은 누를 수 있는 행이고 받는 사람·메시지·상태를 한 번에 읽어 준다', () => {
    mockList = { isPending: false, isError: false, data: [row], refetch: jest.fn() };
    const onOpen = jest.fn();
    const tree = CareList({ groupId: 'g1', onSend: () => {}, onOpen });
    const list = findAll(tree, (el) => el.type === FlatList)[0]!;
    const renderItem = list.props.renderItem as (info: { item: CareListRow; index: number }) => El;
    const item = findAll(renderItem({ item: row, index: 0 }), (el) => el.type === ListRow)[0]!;
    const message = formatCareMessage(row.message, row.emoji);
    expect(item.props.accessibilityLabel).toBe(s.itemLabel(s.toName('엄마'), message, careStatusLabel(row)));
    (item.props.onPress as () => void)();
    expect(onOpen).toHaveBeenCalledWith('r1');
  });

  it('QUALITY: 불러오는 동안 목록 뼈대를 보이고 보내기 버튼은 그대로 있다', () => {
    mockList = { isPending: true, isError: false, refetch: jest.fn() };
    const tree = CareList({ groupId: 'g1', onSend: () => {}, onOpen: () => {} });
    expect(findAll(tree, (el) => el.type === SkeletonList)).toHaveLength(1);
    const send = findAll(tree, (el) => el.type === AppButton)[0]!;
    expect(send.props).toMatchObject({ label: s.send, accessibilityLabel: s.sendLabel });
  });
});
