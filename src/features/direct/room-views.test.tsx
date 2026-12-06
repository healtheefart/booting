import { isValidElement, type ReactElement, type ReactNode } from 'react';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui';

import { MutedBadge, RoomHeaderTitle, RoomListItem } from './room-views';
import { directStrings as s } from './strings';

// groups·social index가 끌어오는 네이티브 저장소는 가짜로 바꾼다.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(NotificationsOffBanner.test.tsx와 같은 방식).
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

/** 트리를 펼친다: MutedBadge 같은 함수 컴포넌트는 불러서 그 결과를 본다 */
function expand(node: ReactNode): ReactNode {
  if (Array.isArray(node)) return node.map(expand);
  if (!isValidElement<Record<string, unknown> & { children?: ReactNode }>(node)) return node;
  if (node.type === MutedBadge) return expand(MutedBadge(node.props as Parameters<typeof MutedBadge>[0]));
  const children = node.props.children;
  return { ...node, props: { ...node.props, children: expand(children) } } as El;
}

const mutedIcons = (tree: ReactNode) =>
  findAll(expand(tree), (el) => el.type === Icon && el.props.name === 'notificationsOff');

describe('MutedBadge', () => {
  it('CHAT-R17: chat_muted면 "알림 꺼짐" 아이콘과 접근성 레이블', () => {
    const icon = MutedBadge({ muted: true }) as El;
    expect(icon.type).toBe(Icon);
    expect(icon.props).toMatchObject({ name: 'notificationsOff', accessibilityLabel: s.muted });
    expect(MutedBadge({ muted: false })).toBeNull();
  });
});

describe('RoomListItem', () => {
  const base = { title: '우리 가족', unread: null, avatar: null, onPress: () => {} };

  it('CHAT-R17: chat_muted면 "알림 꺼짐" 아이콘과 접근성 레이블', () => {
    const tree = RoomListItem({ ...base, muted: true, a11yLabel: '우리 가족 그룹 열기' }) as El;
    expect(mutedIcons(tree)).toHaveLength(1);
    expect(mutedIcons(tree)[0]!.props.accessibilityLabel).toBe(s.muted);
    // 행 전체가 하나로 읽히므로 행 레이블에도 넣는다
    expect(tree.props.accessibilityLabel).toBe(`우리 가족 그룹 열기, ${s.muted}`);
  });

  it('CHAT-R18: 채팅 알림을 끄지 않았으면(활동 소식만 끈 방 포함) 표시가 없다', () => {
    const tree = RoomListItem({ ...base, muted: false, a11yLabel: '우리 가족 그룹 열기' }) as El;
    expect(mutedIcons(tree)).toHaveLength(0);
    expect(tree.props.accessibilityLabel).toBe('우리 가족 그룹 열기');
  });

  it('CHAT-R12, GRP-R24: 안 읽은 수와 1대1 상대 아바타', () => {
    const tree = RoomListItem({
      ...base,
      title: '엄마',
      a11yLabel: s.openLabel('엄마'),
      muted: true,
      unread: '3',
      unreadLabel: '안 읽은 메시지 3개',
      avatar: { name: '엄마', uri: 'https://a' },
    }) as El;
    expect(tree.props.accessibilityLabel).toBe(`${s.openLabel('엄마')}, ${s.muted}, 안 읽은 메시지 3개`);
    const avatar = findAll(tree, (el) => el.type === Avatar)[0]!;
    expect(avatar.props).toMatchObject({ name: '엄마', uri: 'https://a' });
    expect(findAll(tree, (el) => el.type === AppText).map((t) => t.props.children)).toEqual(['엄마', '3']);
  });
});

describe('RoomHeaderTitle', () => {
  it('CHAT-R17: chat_muted면 "알림 꺼짐" 아이콘과 접근성 레이블', () => {
    const tree = RoomHeaderTitle({ title: '우리 가족', muted: true, avatar: null }) as El;
    expect(mutedIcons(tree)).toHaveLength(1);
    const header = findAll(tree, (el) => el.type === AppText)[0]!;
    expect(header.props).toMatchObject({ accessibilityRole: 'header', children: '우리 가족' });
  });

  it('GRP-R24: 1대1 방은 상대 아바타, 알림을 켰으면 표시 없음', () => {
    const tree = RoomHeaderTitle({ title: '엄마', muted: false, avatar: { name: '엄마', uri: null } }) as El;
    expect(mutedIcons(tree)).toHaveLength(0);
    expect(findAll(tree, (el) => el.type === Avatar)).toHaveLength(1);
  });
});
