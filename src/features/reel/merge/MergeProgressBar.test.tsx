import { isValidElement, type ReactElement, type ReactNode } from 'react';

import { FillBar } from '@/components/fill-bar';
import { AppButton } from '@/components/ui';

import type { BarView } from './bar-view';
import { MergeProgressBar } from './MergeProgressBar';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(ReelPlayer.test.tsx와 같은 방식).
const mockBar: { view: BarView | null } = { view: null };
jest.mock('./use-merge-runner', () => ({ useMergeBar: () => ({ view: mockBar.view, onPress: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));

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

const view = (over: Partial<BarView>): BarView => ({
  tone: 'progress',
  text: '합치는 중',
  percent: 40,
  percentLabel: '40%',
  notice: null,
  buttons: [{ id: 'cancel', label: '취소', a11y: '합치기 취소하기' }],
  autoDismissMs: null,
  a11y: '합치는 중, 40%',
  ...over,
});

describe('MergeProgressBar', () => {
  it('MY-R6: 진행 중이면 진행률을 한 번에 읽는 progressbar이고 막대는 쌓인 양 막대(FillBar) 모양', () => {
    mockBar.view = view({});
    const tree = MergeProgressBar();
    const status = findAll(tree, (el) => el.props.accessible === true);
    expect(status).toHaveLength(1);
    expect(status[0]?.props.accessibilityRole).toBe('progressbar');
    expect(status[0]?.props.accessibilityLabel).toBe('합치는 중, 40%');
    const bars = findAll(tree, (el) => el.type === FillBar);
    expect(bars).toHaveLength(1);
    expect(bars[0]?.props.ratio).toBe(0.4);
  });

  it('MY-R6: 버튼은 모두 이름이 있고 터치 44pt 이상, 첫 버튼만 주 버튼이고 [닫기]는 주 버튼이 아님', () => {
    mockBar.view = view({
      tone: 'ready',
      percent: null,
      percentLabel: null,
      buttons: [
        { id: 'save', label: '저장', a11y: '저장하기' },
        { id: 'share', label: '공유', a11y: '공유하기' },
        { id: 'close', label: '닫기', a11y: '닫기' },
      ],
      a11y: '준비됐어요',
    });
    const tree = MergeProgressBar();
    expect(findAll(tree, (el) => el.props.accessible === true)[0]?.props.accessibilityRole).toBe('text');
    expect(findAll(tree, (el) => el.type === FillBar)).toEqual([]);
    const buttons = findAll(tree, (el) => el.type === AppButton);
    expect(buttons.map((b) => b.props.accessibilityLabel)).toEqual(['저장하기', '공유하기', '닫기']);
    expect(buttons.map((b) => b.props.variant)).toEqual(['primary', 'secondary', 'secondary']);
    for (const b of buttons) expect((b.props.style as { minHeight: number }).minHeight).toBeGreaterThanOrEqual(44);

    mockBar.view = view({ tone: 'error', buttons: [{ id: 'close', label: '닫기', a11y: '닫기' }] });
    const onlyClose = findAll(MergeProgressBar(), (el) => el.type === AppButton);
    expect(onlyClose[0]?.props.variant).toBe('secondary');
  });

  it('MY-R6: 작업이 없으면 그리지 않음', () => {
    mockBar.view = null;
    expect(MergeProgressBar()).toBeNull();
  });
});
