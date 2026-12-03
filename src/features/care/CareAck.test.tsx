import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { AppButton } from '@/components/ui';
import { control, touch } from '@/src/lib/theme';

import { CareAck } from './CareAck';
import { careStrings } from './strings';
import type { CareReminder } from './types';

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

let mockRow: CareReminder;
const mockAck = { isPending: false, mutateAsync: jest.fn(() => Promise.resolve()) };

jest.mock('./hooks', () => ({
  useCareReminder: () => ({ isPending: false, isError: false, data: mockRow, refetch: jest.fn() }),
  useAcknowledge: () => mockAck,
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

const s = careStrings.ack;
const base: CareReminder = {
  reminder_id: 'r1',
  group_id: 'g1',
  role: 'received',
  sender_id: 's',
  receiver_id: 'me',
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

const ack = () => CareAck({ reminderId: 'r1', myId: 'me', onClose: () => {} });
const buttons = (tree: ReactNode) => findAll(tree, (el) => el.type === AppButton);

describe('CareAck', () => {
  it('QUALITY: 확인 버튼은 accessibilityLabel·role이 있고 높이 44 이상', () => {
    mockRow = base;
    const found = buttons(ack()).find((el) => el.props.label === s.acknowledge)!;
    expect(found).toBeDefined();
    // 받는 사람이 한 번에 누를 수 있게 촬영 버튼만큼 큰 버튼이다(전 연령).
    expect(found.props.size).toBe('large');
    const rendered = AppButton(found.props as Parameters<typeof AppButton>[0]) as El;
    expect(rendered.props.accessibilityRole).toBe('button');
    expect(rendered.props.accessibilityLabel).toBe(s.acknowledgeLabel);
    const style = StyleSheet.flatten(rendered.props.style as never) as { minHeight?: number };
    expect(style.minHeight ?? 0).toBeGreaterThanOrEqual(touch.min);
    expect(style.minHeight ?? 0).toBeGreaterThanOrEqual(control.recordButton);
  });

  it('CARE-R4: 보낸 사람이 열면 확인 버튼 없이 닫기만 있다', () => {
    mockRow = { ...base, role: 'sent' };
    const labels = buttons(ack()).map((el) => el.props.label);
    expect(labels).not.toContain(s.acknowledge);
    expect(labels).toContain(careStrings.common.close);
  });

  it('CARE-R4: 확인을 누르면 그 챙겨주기를 확인 처리한다', () => {
    mockRow = base;
    const found = buttons(ack()).find((el) => el.props.label === s.acknowledge)!;
    (found.props.onPress as () => void)();
    expect(mockAck.mutateAsync).toHaveBeenCalledWith({ groupId: 'g1', reminderId: 'r1' });
  });
});
