import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Alert, StyleSheet } from 'react-native';

import { BackButton } from '@/components/back-button';
import { AppButton } from '@/components/ui';
import { touch } from '@/src/lib/theme';

import { CareDetail } from './CareDetail';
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

const mutation = () => ({ isPending: false, mutateAsync: jest.fn(() => Promise.resolve()) });
const mockStop = mutation();
const mockCancel = mutation();
let mockRow: CareReminder;

jest.mock('./hooks', () => ({
  useCareReminder: () => ({ isPending: false, isError: false, data: mockRow, refetch: jest.fn() }),
  useCareStopped: () => ({ isPending: false, isError: false, data: false, refetch: jest.fn() }),
  useAcknowledge: () => mutation(),
  useStopCare: () => mockStop,
  useResumeCare: () => mutation(),
  useCancelCare: () => mockCancel,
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

const s = careStrings.detail;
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

const detail = () => CareDetail({ reminderId: 'r1', myId: 'me', onBack: () => {} });
const button = (tree: ReactNode, label: string) =>
  findAll(tree, (el) => el.type === AppButton && el.props.label === label)[0]!;

type AlertButton = { text: string; style?: string; onPress?: () => void };

describe('CareDetail', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('보안: 그만 받기·취소는 destructive 확인을 거쳐서만 서버 함수를 부름', () => {
    mockRow = base;
    (button(detail(), s.stop).props.onPress as () => void)();
    expect(mockStop.mutateAsync).not.toHaveBeenCalled();
    let buttons = (Alert.alert as jest.Mock).mock.calls[0]![2] as AlertButton[];
    expect(buttons.find((b) => b.style === 'cancel')?.onPress).toBeUndefined();
    buttons.find((b) => b.style === 'destructive')!.onPress!();
    expect(mockStop.mutateAsync).toHaveBeenCalledTimes(1);

    mockRow = { ...base, role: 'sent' };
    (button(detail(), s.cancel).props.onPress as () => void)();
    expect(mockCancel.mutateAsync).not.toHaveBeenCalled();
    buttons = (Alert.alert as jest.Mock).mock.calls[1]![2] as AlertButton[];
    buttons.find((b) => b.style === 'destructive')!.onPress!();
    expect(mockCancel.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it('QUALITY: 확인·그만 받기 버튼은 accessibilityLabel·role이 있고 높이 44 이상', () => {
    mockRow = base;
    const tree = detail();
    const back = findAll(
      tree,
      (el) => el.type === BackButton && el.props.accessibilityLabel === careStrings.common.backLabel,
    )[0]!;
    expect(back).toBeDefined();
    const targets = [
      { found: button(tree, s.acknowledge), render: AppButton },
      { found: button(tree, s.stop), render: AppButton },
      { found: back, render: BackButton },
    ];
    for (const { found, render } of targets) {
      expect(found).toBeDefined();
      const rendered = (render as (p: unknown) => unknown)(found.props) as El;
      expect(rendered.props.accessibilityRole).toBe('button');
      expect(typeof rendered.props.accessibilityLabel).toBe('string');
      const style = StyleSheet.flatten(rendered.props.style as never) as { minHeight?: number };
      expect(style.minHeight ?? 0).toBeGreaterThanOrEqual(touch.min);
    }
  });

  it('CARE-R4: 받은 것의 확인 버튼은 크게, 그만 받기는 위험 버튼이 아닌 보조 버튼으로 둔다', () => {
    mockRow = base;
    const tree = detail();
    expect(button(tree, s.acknowledge).props.size).toBe('large');
    expect(button(tree, s.stop).props.variant).toBe('secondary');
  });
});
