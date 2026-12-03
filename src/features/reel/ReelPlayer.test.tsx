import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui';
import type { ChallengeField } from '@/src/features/challenges';
import { cameraColors } from '@/src/lib/theme';

import { ReelPlayer } from './ReelPlayer';
import { reelStrings } from './strings';
import type { ReelClip, Step } from './types';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다. useState는 정해 둔 값(지금 단계, 활성 칸)을 차례로 돌려준다.
const mockStates: unknown[] = [];
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (init: unknown) => [mockStates.length > 0 ? mockStates.shift() : init, jest.fn()],
    useEffect: () => undefined,
  };
});
jest.mock('expo-video', () => ({ useVideoPlayer: jest.fn(() => ({})), VideoView: jest.fn(() => null) }));
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));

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

const clip = (id: string, memo: string | null): ReelClip => ({
  record_id: id,
  video_path: `g/c/${id}.mp4`,
  thumb_path: null,
  duration_ms: 3000,
  captured_at: '2026-11-25T23:12:00Z',
  values: { amount: 4500 },
  video_expired: false,
  memo,
});
const fields: ChallengeField[] = [
  { key: 'amount', label: '금액', kind: 'number', unit: '원', options: null, required: false, sort_order: 0 },
];

const renderAt = (clips: ReelClip[], step: Step) => {
  mockStates.length = 0;
  mockStates.push(step, 0);
  return ReelPlayer({ clips, fields, urls: {} });
};

const styleOf = (el: El | undefined) =>
  (StyleSheet.flatten(el?.props.style as never) ?? {}) as { top?: number; bottom?: number; backgroundColor?: string };

describe('ReelPlayer 겹침(REEL-R4)', () => {
  it('REEL-R4: 메모가 있는 클립은 재생 중 메모를 위쪽에 보여 줌', () => {
    const clips = [clip('r1', '오늘도 완주'), clip('r2', null)];
    const tree = renderAt(clips, { kind: 'play', index: 0, preloadIndex: 1 });

    // 메모는 영상 위쪽 반투명 바탕 위 흰 글자
    const memoText = findAll(tree, (el) => el.type === AppText && textOf(el.props.children) === '오늘도 완주');
    expect(memoText).toHaveLength(1);
    expect(memoText[0]?.props.color).toBe(cameraColors.onCamera);
    const memoBox = findAll(
      tree,
      (el) => styleOf(el).top !== undefined && findAll(el.props.children, (c) => c === memoText[0]).length > 0,
    );
    expect(memoBox).toHaveLength(1);
    expect(styleOf(memoBox[0]).backgroundColor).toBe(cameraColors.scrim);
    expect(styleOf(memoBox[0]).bottom).toBeUndefined();

    // 아래쪽 촬영 시각·입력값 겹침은 그대로
    const bottom = findAll(tree, (el) => el.type === AppText && textOf(el.props.children) === '08:12 · ₩4,500');
    expect(bottom).toHaveLength(1);

    // 접근성: 겹침 레이블에 메모가 들어간다(한 번만 읽히게 메모 칸은 따로 읽지 않는다)
    const labelled = findAll(tree, (el) => el.props.accessible === true);
    expect(labelled).toHaveLength(1);
    expect(labelled[0]?.props.accessibilityLabel).toBe(
      reelStrings.overlayLabel(reelStrings.playerLabel(1, 2), '08:12 · ₩4,500', '오늘도 완주'),
    );
    expect(String(labelled[0]?.props.accessibilityLabel)).toContain('오늘도 완주');

    // 메모가 없는 클립은 위쪽 겹침이 없고 레이블도 예전 그대로
    const next = renderAt(clips, { kind: 'play', index: 1, preloadIndex: null });
    expect(findAll(next, (el) => styleOf(el).top !== undefined && styleOf(el).backgroundColor !== undefined)).toEqual(
      [],
    );
    expect(findAll(next, (el) => el.props.accessible === true)[0]?.props.accessibilityLabel).toBe(
      `${reelStrings.playerLabel(2, 2)}. 08:12 · ₩4,500`,
    );

    // 안내 중(재생 아님)에는 메모를 보이지 않는다
    const notice = renderAt(clips, { kind: 'notice', index: 0, message: '불러오지 못한 클립', ms: 1500 });
    expect(findAll(notice, (el) => el.type === AppText && textOf(el.props.children) === '오늘도 완주')).toEqual([]);
  });
  it('접근성: 아래쪽 촬영 시각 겹침과 안내 문구는 어둠막·영상 바탕 위 흰 글자(cameraColors)', () => {
    const clips = [clip('r1', null)];
    const tree = renderAt(clips, { kind: 'play', index: 0, preloadIndex: null });
    const overlayText = findAll(tree, (el) => el.type === AppText && textOf(el.props.children) === '08:12 · ₩4,500');
    expect(overlayText[0]?.props.color).toBe(cameraColors.onCamera);
    const overlayBox = findAll(
      tree,
      (el) => styleOf(el).bottom !== undefined && findAll(el.props.children, (c) => c === overlayText[0]).length > 0,
    );
    expect(overlayBox).toHaveLength(1);
    expect(styleOf(overlayBox[0]).backgroundColor).toBe(cameraColors.scrim);
    expect(styleOf(tree as El).backgroundColor).toBe(cameraColors.stage);

    const notice = renderAt(clips, { kind: 'notice', index: 0, message: '불러오지 못한 클립', ms: 1500 });
    const alert = findAll(notice, (el) => el.props.accessibilityRole === 'alert');
    expect(alert).toHaveLength(1);
    const noticeText = findAll(alert[0]?.props.children, (el) => el.type === AppText);
    expect(noticeText[0]?.props.color).toBe(cameraColors.onCamera);
  });
});
