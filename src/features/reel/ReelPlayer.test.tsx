import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { ClipCaption } from '@/components/clip-caption';
import { AppText } from '@/components/ui';
import type { ChallengeField } from '@/src/features/challenges';
import { cameraColors } from '@/src/lib/theme';

import { captionParts, fitRect } from './caption';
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

const layout = { width: 1000, height: 360 };
const renderAt = (clips: ReelClip[], step: Step) => {
  mockStates.length = 0;
  mockStates.push(step, 0, layout);
  return ReelPlayer({ clips, fields, urls: {} });
};

type Style = {
  position?: string;
  top?: number;
  left?: number;
  width?: number;
  height?: number;
  backgroundColor?: string;
};
const styleOf = (el: El | undefined) => (StyleSheet.flatten(el?.props.style as never) ?? {}) as Style;
const captions = (tree: ReactNode) => findAll(tree, (el) => el.type === ClipCaption);
/** 글자판을 감싼 칸(접근성 레이블을 가진 하나) */
const captionBox = (tree: ReactNode) => findAll(tree, (el) => el.props.accessible === true);

describe('ReelPlayer 글자판(REEL-R4)', () => {
  it('REEL-R4: 재생 중 클립의 글자판을 보여 줌', () => {
    const clips = [clip('r1', '오늘도 완주'), clip('r2', null)];
    const tree = renderAt(clips, { kind: 'play', index: 0, preloadIndex: 1 });
    const caption = captions(tree);
    expect(caption).toHaveLength(1);
    expect(caption[0]?.props.parts).toEqual(captionParts(clips[0] as ReelClip, fields));
    expect(caption[0]?.props.parts).toMatchObject({ time: '08:12', memo: '오늘도 완주', valuesLine: '₩4,500' });

    // 영상이 contain으로 놓인 사각형 위에 같은 크기로 겹친다(새김과 같은 비율)
    const rect = fitRect(layout.width, layout.height);
    expect(caption[0]?.props).toMatchObject({ width: rect.width, height: rect.height });
    const box = captionBox(tree);
    expect(box).toHaveLength(1);
    expect(findAll(box[0]?.props.children, (el) => el.type === ClipCaption)).toHaveLength(1);
    expect(styleOf(box[0])).toMatchObject({
      position: 'absolute',
      left: rect.x,
      top: rect.y,
      width: rect.width,
      height: rect.height,
    });
    expect(box[0]?.props.pointerEvents).toBe('none');

    // 다음 클립으로 넘어가면 그 클립의 글자판
    const next = renderAt(clips, { kind: 'play', index: 1, preloadIndex: null });
    expect(captions(next)[0]?.props.parts).toEqual(captionParts(clips[1] as ReelClip, fields));
  });

  it('REEL-R4: 메모가 있는 클립은 재생 중 글자판에 메모를 보여 주고 레이블에 함께 읽어 줌', () => {
    const clips = [clip('r1', '오늘도 완주'), clip('r2', null)];
    const tree = renderAt(clips, { kind: 'play', index: 0, preloadIndex: 1 });

    // 메모는 글자판(시각 아래)에 들어간다. 따로 겹치는 메모 칸은 없다
    expect(captions(tree)[0]?.props.parts).toMatchObject({ memo: '오늘도 완주' });
    expect(findAll(tree, (el) => el.type === AppText && textOf(el.props.children) === '오늘도 완주')).toEqual([]);

    // 접근성: 글자판 칸 하나만 읽고, 레이블에 메모가 들어간다
    const labelled = captionBox(tree);
    expect(labelled).toHaveLength(1);
    expect(labelled[0]?.props.accessibilityLabel).toBe(
      reelStrings.overlayLabel(reelStrings.playerLabel(1, 2), '08:12 · ₩4,500', '오늘도 완주'),
    );
    expect(String(labelled[0]?.props.accessibilityLabel)).toContain('오늘도 완주');

    // 메모가 없는 클립은 글자판에 메모가 없고 레이블도 예전 그대로
    const next = renderAt(clips, { kind: 'play', index: 1, preloadIndex: null });
    expect(captions(next)[0]?.props.parts).toMatchObject({ memo: null });
    expect(captionBox(next)[0]?.props.accessibilityLabel).toBe(`${reelStrings.playerLabel(2, 2)}. 08:12 · ₩4,500`);

    // 안내 중(재생 아님)에는 글자판을 보이지 않는다
    const notice = renderAt(clips, { kind: 'notice', index: 0, message: '불러오지 못한 클립', ms: 1500 });
    expect(captions(notice)).toEqual([]);
    expect(captionBox(notice)).toEqual([]);
  });

  it('접근성: 글자판은 영상 바탕 위, 안내 문구는 영상 바탕 위 흰 글자(cameraColors)', () => {
    const clips = [clip('r1', null)];
    const tree = renderAt(clips, { kind: 'play', index: 0, preloadIndex: null });
    // 글자판 글자색·어둠막은 ClipCaption이 cameraColors로 그린다(clip-caption.test.tsx)
    expect(captions(tree)).toHaveLength(1);
    expect(styleOf(tree as El).backgroundColor).toBe(cameraColors.stage);
    // 크기를 받기 전(0×0)에도 글자판 요소는 있고, ClipCaption이 0 크기면 아무것도 그리지 않는다
    mockStates.length = 0;
    mockStates.push({ kind: 'play', index: 0, preloadIndex: null }, 0);
    const before = ReelPlayer({ clips, fields, urls: {} });
    expect(captions(before)[0]?.props).toMatchObject({ width: 0, height: 0 });

    const notice = renderAt(clips, { kind: 'notice', index: 0, message: '불러오지 못한 클립', ms: 1500 });
    const alert = findAll(notice, (el) => el.props.accessibilityRole === 'alert');
    expect(alert).toHaveLength(1);
    const noticeText = findAll(alert[0]?.props.children, (el) => el.type === AppText);
    expect(noticeText[0]?.props.color).toBe(cameraColors.onCamera);
  });
});
