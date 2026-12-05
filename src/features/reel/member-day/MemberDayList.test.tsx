import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { IconTitle } from '@/src/features/challenges';

import { cellUrlQuery } from './hooks';
import { MemberDayCell, MemberDayList, type CellProps } from './MemberDayList';
import type { MemberClip, MemberDay } from './queries';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다. useState는 정해 둔 값을 차례로 돌려준다.
const mockStates: unknown[] = [];
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (init: unknown) => [mockStates.length > 0 ? mockStates.shift() : init, jest.fn()],
    useEffect: () => undefined,
    useRef: (init: unknown) => ({ current: init }),
    useCallback: (fn: unknown) => fn,
  };
});
jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));
jest.mock('expo-video', () => ({ useVideoPlayer: jest.fn(() => ({})), VideoView: jest.fn(() => null) }));
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
const mockSign = jest.fn(async (_c: unknown, _b: string, paths: string[]) =>
  Object.fromEntries(paths.map((p) => [p, `https://signed/${p}`])),
);
jest.mock('@/src/lib/storage-urls', () => ({
  createSignedUrlMap: (...args: [unknown, string, string[]]) => mockSign(...args),
}));
jest.mock('@/components/ui', () => {
  const actual = jest.requireActual<typeof import('@/components/ui')>('@/components/ui');
  return { ...actual, useReduceMotion: () => false };
});
const mockDays: { data: MemberDay[] | undefined } = { data: undefined };
jest.mock('./hooks', () => {
  const actual = jest.requireActual<typeof import('./hooks')>('./hooks');
  return {
    ...actual,
    useCellUrls: () => ({ data: undefined, dataUpdatedAt: 0, refetch: jest.fn() }),
    useMemberDays: () => ({
      data: mockDays.data,
      isSuccess: mockDays.data !== undefined,
      isPending: mockDays.data === undefined,
      isError: false,
      refetch: jest.fn(),
    }),
  };
});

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
  if (isValidElement<Record<string, unknown> & { children?: ReactNode }>(node)) {
    const p = node.props;
    const own = typeof p.title === 'string' ? p.title : '';
    return own + textOf(p.children);
  }
  return '';
};

const byLabel = (tree: ReactNode, label: string) => findAll(tree, (el) => el.props.accessibilityLabel === label);
const labels = (tree: ReactNode) =>
  findAll(tree, (el) => typeof el.props.accessibilityLabel === 'string').map(
    (el) => el.props.accessibilityLabel as string,
  );

const clip = (id: string, over: Partial<MemberClip> = {}): MemberClip => ({
  recordId: id,
  challengeId: `ch-${id}`,
  challengeTitle: '아침 운동',
  challengeIcon: '🏃',
  videoPath: `g/${id}.mp4`,
  thumbPath: `g/${id}.jpg`,
  capturedAt: '2026-12-05T00:00:00Z',
  memo: null,
  values: {},
  fields: [],
  ...over,
});

const day = (userId: string, clips: MemberClip[]): MemberDay => ({ userId, name: userId, left: false, clips });

const cellProps = (over: Partial<CellProps> = {}): CellProps => ({
  day: day('mom', [clip('r1'), clip('r2', { challengeId: 'ch-other', challengeTitle: '물 마시기' })]),
  dayKey: '2026-12-05',
  visible: true,
  playing: false,
  sound: false,
  showChallenge: true,
  onTap: jest.fn(),
  onToggleSound: jest.fn(),
  onOpenReel: jest.fn(),
  ...over,
});

beforeEach(() => {
  mockStates.length = 0;
  mockSign.mockClear();
  mockDays.data = undefined;
});

describe('MemberDayCell', () => {
  it('REEL-R16: 아이콘 접근성 레이블과 44 이상', () => {
    const off = MemberDayCell(cellProps());
    const on = MemberDayCell(cellProps({ sound: true }));
    const buttons = [...byLabel(off, '소리 켜기'), ...byLabel(on, '소리 끄기'), ...byLabel(off, '크게 보기')];
    expect(buttons).toHaveLength(3);
    for (const b of buttons) {
      expect(b.props.accessibilityRole).toBe('button');
      const style = StyleSheet.flatten(b.props.style as never) as { minWidth: number; minHeight: number };
      expect(style.minWidth).toBeGreaterThanOrEqual(44);
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
    }
  });

  it('REEL-R16: 크게 보기를 누르면 그 사람 하루 영상을 지금 클립부터 엶', () => {
    const onOpenReel = jest.fn();
    // 지금 클립 = 두 번째(useState 첫 값이 index)
    mockStates.push(1);
    const tree = MemberDayCell(cellProps({ onOpenReel }));
    const [expand] = byLabel(tree, '크게 보기');
    (expand?.props.onPress as () => void)();
    expect(onOpenReel).toHaveBeenCalledWith({
      challengeId: 'ch-other',
      userId: 'mom',
      day: '2026-12-05',
      recordId: 'r2',
    });
  });

  it('REEL-R15: 그룹 목록 칸 제목은 기본 제목만, 개인 제목 없음', () => {
    const withCustom = { ...clip('r1'), custom_title: '나만 보는 제목' } as MemberClip;
    const tree = MemberDayCell(cellProps({ day: day('mom', [withCustom]) }));
    const titles = findAll(tree, (el) => el.type === IconTitle);
    expect(titles.map((t) => t.props.title)).toEqual(['아침 운동']);
    expect(JSON.stringify(textOf(tree))).not.toContain('나만 보는 제목');
    // 챌린지 목록은 챌린지 제목을 칸마다 보이지 않는다.
    const challengeTree = MemberDayCell(cellProps({ showChallenge: false }));
    expect(findAll(challengeTree, (el) => el.type === IconTitle)).toHaveLength(0);
  });

  it('REEL-R16: 기록 없는 사람은 이름과 "아직 기록 없음" 한 줄', () => {
    const tree = MemberDayCell(cellProps({ day: day('dad', []) }));
    expect(textOf(tree)).toBe('dad · 아직 기록 없음');
    expect(labels(tree)).toEqual([]);
  });

  it('REEL-R16: 서명 URL은 화면에 보이는 칸의 클립만 요청', async () => {
    const visibleCell = [clip('a')];
    const hiddenCell = [clip('b')];
    expect(cellUrlQuery(hiddenCell, false).enabled).toBe(false);
    const visible = cellUrlQuery(visibleCell, true);
    expect(visible.enabled).toBe(true);
    await visible.queryFn();
    expect(mockSign).toHaveBeenCalledTimes(1);
    expect(mockSign.mock.calls[0]?.[2]).toEqual(['g/a.mp4', 'g/a.jpg']);
    // 목록은 화면에 보이지 않는 칸에 visible=false를 넘긴다.
    mockDays.data = [day('a', visibleCell), day('b', hiddenCell)];
    // useState 순서: day, visibleIds, fullyVisibleIds, scrolling, tapped, soundId
    mockStates.push('2026-12-05', ['a'], ['a'], false, [], null);
    const list = MemberDayList({
      scope: { groupId: 'g', challengeId: null },
      today: '2026-12-05',
      minDay: '2026-12-01',
      onOpenReel: jest.fn(),
    });
    const render = list.props.renderItem as (a: { item: MemberDay }) => ReactElement<CellProps>;
    const data = list.props.data as MemberDay[];
    const cells = data.map((item) => render({ item }).props);
    expect(cells.map((c) => [c.day.userId, c.visible, c.playing])).toEqual([
      ['a', true, true],
      ['b', false, false],
    ]);
  });
});

describe('MemberDayList', () => {
  it('REEL-R15: 그룹 목록에 저장·공유 버튼 없음', () => {
    mockDays.data = [day('mom', [clip('r1')])];
    const list = MemberDayList({
      scope: { groupId: 'g', challengeId: null },
      today: '2026-12-05',
      minDay: '2026-12-01',
      onOpenReel: jest.fn(),
    });
    const render = list.props.renderItem as (a: { item: MemberDay }) => ReactElement<CellProps>;
    const cell = MemberDayCell(render({ item: mockDays.data[0] as MemberDay }).props);
    const all = [...labels(list.props.ListHeaderComponent as ReactNode), ...labels(cell)];
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((l) => /저장|공유/.test(l))).toEqual([]);
  });

  it('REEL-R16: 아무도 기록이 없으면 "이날은 기록이 없어요"', () => {
    mockDays.data = [day('mom', []), day('dad', [])];
    const list = MemberDayList({
      scope: { groupId: 'g', challengeId: 'c' },
      today: '2026-12-05',
      minDay: '2026-12-01',
      onOpenReel: jest.fn(),
    });
    expect(list.props.data).toEqual([]);
    expect(textOf(list.props.ListEmptyComponent as ReactNode)).toBe('이날은 기록이 없어요');
  });

  it('REEL-R16: 오늘이면 다음 날 화살표가 꺼져 있음', () => {
    mockDays.data = [];
    const list = MemberDayList({
      scope: { groupId: 'g', challengeId: 'c' },
      today: '2026-12-05',
      minDay: '2026-12-01',
      onOpenReel: jest.fn(),
    });
    const header = list.props.ListHeaderComponent as ReactElement<{ children: ReactNode }>;
    const nav = findAll(header, (el) => typeof el.props.canNext === 'boolean')[0];
    expect(nav?.props).toMatchObject({ title: '오늘', canPrev: true, canNext: false });
  });
});
