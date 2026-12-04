import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';

import type { ChallengeField } from '@/src/features/challenges';
import { captionParts, type CaptionParts } from '@/src/features/reel/caption';
import { cameraColors } from '@/src/lib/theme';

import { ClipCaption } from './clip-caption';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(ReelPlayer.test.tsx와 같은 방식).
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

type Style = {
  position?: string;
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  justifyContent?: string;
  alignItems?: string;
  fontSize?: number;
  fontWeight?: string;
  color?: string;
  backgroundColor?: string;
  width?: number;
  height?: number;
};
const styleOf = (el: El | undefined) => (StyleSheet.flatten(el?.props.style as never) ?? {}) as Style;

const fields: ChallengeField[] = [
  { key: 'amount', label: '금액', kind: 'number', unit: '원', options: null, required: false, sort_order: 0 },
  { key: 'menu', label: '메뉴', kind: 'text', unit: null, options: null, required: false, sort_order: 1 },
];

const full: CaptionParts = { time: '08:12', memo: '오늘도 완주', valuesLine: '₩4,500 · 커피', topText: null };

const texts = (tree: ReactNode) => findAll(tree, (el) => el.type === Text);
const textEl = (tree: ReactNode, s: string) => texts(tree).find((t) => textOf(t.props.children) === s);
/** 글자 요소를 품은 가장 바깥 줄 칸(바탕이 있는 칸) */
const boxOf = (tree: ReactNode, t: El | undefined) =>
  findAll(
    tree,
    (el) =>
      el.type !== Text && styleOf(el).position === 'absolute' && findAll(el.props.children, (c) => c === t).length > 0,
  ).at(-1);

describe('ClipCaption(REEL-R4)', () => {
  it('REEL-R4: 개인 제목·사람 이름은 받지도 넣지도 않음', () => {
    const clip = {
      captured_at: '2026-11-22T23:12:30Z',
      values: { amount: 4500, menu: '커피' },
      memo: '오늘도 완주',
      custom_title: '나만 보는 제목',
      display_name: '홍길동',
    };
    const parts = captionParts(clip, fields);
    const secrets = ['나만 보는 제목', '홍길동'];
    for (const v of Object.values(parts)) {
      for (const s of secrets) expect(String(v)).not.toContain(s);
    }
    const all = textOf(ClipCaption({ parts, width: 1280, height: 720 }));
    expect(all).toContain('08:12');
    for (const s of secrets) expect(all).not.toContain(s);
    // 위쪽 글을 넘기지 않으면 위쪽 글도 없다
    expect(parts.topText).toBeNull();
  });

  it('REEL-R4: 40자 메모와 긴 입력값 줄은 줄바꿈·말줄임으로 글자판 안에 들어감', () => {
    const parts: CaptionParts = {
      time: '08:12',
      memo: '가'.repeat(40),
      valuesLine: Array.from({ length: 12 }, (_, i) => `항목${i} 아주 긴 값`).join(' · '),
      topText: '쪽지 글'.repeat(10),
    };
    const tree = ClipCaption({ parts, width: 640, height: 360 });
    const memo = textEl(tree, parts.memo ?? '');
    expect(memo?.props).toMatchObject({ numberOfLines: 2, adjustsFontSizeToFit: true, allowFontScaling: false });
    expect(memo?.props.minimumFontScale).toBeGreaterThan(0);
    expect(memo?.props.minimumFontScale).toBeLessThan(1);
    const values = textEl(tree, parts.valuesLine ?? '');
    expect(values?.props).toMatchObject({
      numberOfLines: 1,
      ellipsizeMode: 'tail',
      adjustsFontSizeToFit: true,
      allowFontScaling: false,
    });
    const top = textEl(tree, parts.topText ?? '');
    expect(top?.props.numberOfLines).toBe(2);
    // 모든 글줄은 글자판 칸 안에서 좌우 여백을 두고 놓인다
    for (const t of [memo, values, top]) {
      const box = styleOf(boxOf(tree, t));
      expect(box.left).toBeGreaterThan(0);
      expect(box.right).toBeGreaterThan(0);
    }
    // 글자판 칸은 넘친 글자를 잘라 밖으로 나가지 않는다
    expect(styleOf(tree as El)).toMatchObject({ width: 640, height: 360, overflow: 'hidden' });
  });

  it('REEL-R4: 시각은 가운데, 메모는 그 아래, 입력값은 맨 아래', () => {
    const at = (width: number, height: number) => ClipCaption({ parts: full, width, height });
    const tree = at(1280, 720);
    const time = textEl(tree, '08:12');
    const memo = textEl(tree, '오늘도 완주');
    const values = textEl(tree, '₩4,500 · 커피');
    // 시각: 칸 전체를 덮는 층 안에서 세로·가로 가운데, 굵게
    const timeBox = styleOf(boxOf(tree, time));
    expect(timeBox).toMatchObject({
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      justifyContent: 'center',
      alignItems: 'center',
    });
    expect(styleOf(time).fontWeight).toBe('700');
    // 메모: 가운데보다 아래(시각 바로 아래)에서 시작, 입력값: 맨 아래
    const memoBox = styleOf(boxOf(tree, memo));
    expect(memoBox.top).toBeGreaterThan(720 / 2);
    expect(memoBox.top).toBeLessThan(720 * 0.75);
    expect(memoBox.bottom).toBeUndefined();
    const valuesBox = styleOf(boxOf(tree, values));
    expect(valuesBox.bottom).toBeDefined();
    expect(valuesBox.bottom).toBeLessThan(720 * 0.1);
    expect(valuesBox.top).toBeUndefined();
    // 시각이 가장 크고, 메모, 입력값 순
    const size = (el: El | undefined) => styleOf(el).fontSize ?? 0;
    expect(size(time)).toBeGreaterThan(size(memo));
    expect(size(memo)).toBeGreaterThan(size(values));
    // 영상 위 흰 글자, 각 글줄 뒤 반투명 바탕(cameraColors)
    for (const t of [time, memo, values]) {
      expect(styleOf(t).color).toBe(cameraColors.onCamera);
      expect(t?.props.allowFontScaling).toBe(false);
    }
    const scrims = findAll(tree, (el) => styleOf(el).backgroundColor === cameraColors.scrim);
    expect(scrims.length).toBe(3);
    // 낭독기에서는 숨기고 누름을 가로채지 않는다(레이블은 부르는 쪽이 준다)
    expect((tree as El).props).toMatchObject({
      pointerEvents: 'none',
      importantForAccessibility: 'no-hide-descendants',
      accessibilityElementsHidden: true,
    });

    // 미리보기(640×360)와 새김(1280×720)에서 글자 크기·배치 비율이 같다
    const small = at(640, 360);
    for (const s of ['08:12', '오늘도 완주', '₩4,500 · 커피']) {
      expect(size(textEl(small, s)) / 360).toBeCloseTo(size(textEl(tree, s)) / 720, 6);
    }
    expect((styleOf(boxOf(small, textEl(small, '오늘도 완주'))).top ?? 0) / 360).toBeCloseTo(
      (memoBox.top ?? 0) / 720,
      6,
    );
    expect((styleOf(boxOf(small, textEl(small, '₩4,500 · 커피'))).bottom ?? 0) / 360).toBeCloseTo(
      (valuesBox.bottom ?? 0) / 720,
      6,
    );

    // 메모·입력값이 없으면 그 요소를 그리지 않는다
    const bare = ClipCaption({ parts: { ...full, memo: null, valuesLine: null }, width: 1280, height: 720 });
    expect(texts(bare).map((t) => textOf(t.props.children))).toEqual(['08:12']);
    // 크기가 아직 없으면 아무것도 그리지 않는다
    expect(ClipCaption({ parts: full, width: 0, height: 0 })).toBeNull();
  });
});

describe('글자판 로그', () => {
  it('REEL-R4: 글자판을 만들고 그리는 동안 입력값을 로그에 남기지 않음', () => {
    const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;
    const spies = methods.map((m) => jest.spyOn(console, m).mockImplementation(() => undefined));
    try {
      const parts = captionParts(
        { captured_at: '2026-11-22T23:12:30Z', values: { amount: 4500, menu: '커피' }, memo: '오늘도 완주' },
        fields,
      );
      ClipCaption({ parts, width: 1280, height: 720 });
      ClipCaption({ parts: { ...parts, valuesLine: 'x'.repeat(500) }, width: 640, height: 360 });
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
    // 글자판 모듈에는 로그·오류 보고 호출이 없다(입력값·메모가 로그로 새지 않게).
    const fs = jest.requireActual<typeof import('fs')>('fs');
    const path = jest.requireActual<typeof import('path')>('path');
    for (const file of ['src/features/reel/caption.ts', 'components/clip-caption.tsx']) {
      const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
      expect(src).not.toMatch(/console\.|Sentry|captureException|captureMessage/);
    }
  });
});
