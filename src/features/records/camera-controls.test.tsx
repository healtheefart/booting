import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { AppText } from '@/components/ui';
import { cameraColors, touch, typeScale } from '@/src/lib/theme';

import { CameraControls } from './camera-controls';
import { recordStrings } from './strings';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(record-review.test.tsx와 같은 방식).
// CameraControls는 props만 받아 그리므로 훅을 바꿀 필요가 없다.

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

// Android AppText가 한글 사이에 넣는 U+2060은 props children에는 없지만, 혹시 몰라 지우고 비교한다.
const clean = (s: string) => s.replace(/⁠/g, '');
const textOf = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return clean(String(node));
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
};
const texts = (tree: ReactNode) => findAll(tree, (el) => el.type === AppText).map((el) => textOf(el.props.children));

const noop = () => undefined;
const props = (over: Partial<Parameters<typeof CameraControls>[0]> = {}): Parameters<typeof CameraControls>[0] => ({
  insets: { top: 0, right: 44, bottom: 21, left: 44 },
  clock: '08:12',
  ready: true,
  recording: false,
  elapsedMs: 0,
  reduceMotion: false,
  notice: null,
  hasTorch: true,
  torch: false,
  onClose: noop,
  onToggleTorch: noop,
  onFlip: noop,
  onRecord: noop,
  ...over,
});

const pressables = (tree: ReactNode) => findAll(tree, (el) => el.type === Pressable);
const byLabel = (tree: ReactNode, label: string) =>
  pressables(tree).find((el) => el.props.accessibilityLabel === label);

describe('가로 촬영 화면 배치(REC-R21)', () => {
  it('REC-R21: 세로여도 촬영 버튼은 켜져 있고 막는 문구 없음', () => {
    const tree = CameraControls(props());
    const record = byLabel(tree, recordStrings.camera.recordButtonLabel);
    expect(record).toBeDefined();
    expect(record?.props.disabled).toBe(false);
    expect(record?.props.accessibilityState).toMatchObject({ disabled: false });
    // 방향 prop이 없으니 휴대폰 방향과 상관없이 같은 화면이다. 가로로 돌리라는 문구도 없다.
    const all = texts(tree).join('\n');
    expect(all).not.toMatch(/가로|세로|돌려|돌리/);
    // 준비 전에만 꺼진다(기존 동작 유지)
    const notReady = byLabel(CameraControls(props({ ready: false })), recordStrings.camera.recordButtonLabel);
    expect(notReady?.props.disabled).toBe(true);
  });

  it('REC-R21: topText가 있으면 위쪽에 보이고 없으면 없음', () => {
    const tree = CameraControls(props({ topText: '오늘 저녁 뭐 먹었어?' }));
    const top = findAll(tree, (el) => el.type === AppText && textOf(el.props.children) === '오늘 저녁 뭐 먹었어?');
    expect(top).toHaveLength(1);
    for (const empty of [undefined, '', '  ']) {
      const t = CameraControls(props({ topText: empty }));
      expect(texts(t)).not.toContain('오늘 저녁 뭐 먹었어?');
      expect(findAll(t, (el) => el.props.testID === 'camera-top-text')).toHaveLength(0);
    }
    // 앞뒤 공백은 지우고 보인다
    expect(texts(CameraControls(props({ topText: '  안녕  ' })))).toContain('안녕');
  });

  it('REC-R21: 가운데에 지금 시각을 크게 보여 줌', () => {
    const tree = CameraControls(props({ clock: '23:59' }));
    const clock = findAll(tree, (el) => el.type === AppText && textOf(el.props.children) === '23:59');
    expect(clock).toHaveLength(1);
    const p = clock[0]?.props as { variant?: keyof typeof typeScale; size?: number; color?: string };
    const size = p.variant ? typeScale[p.variant].size : (p.size ?? 0);
    expect(size).toBeGreaterThanOrEqual(typeScale.display.size);
    expect(p.color).toBe(cameraColors.onCamera);
    // 시각을 담은 칸은 화면 가운데에 놓인다
    const holder = findAll(tree, (el) => el.props.testID === 'camera-clock')[0];
    expect(holder).toBeDefined();
    expect(findAll(holder?.props.children, (el) => el === clock[0])).toHaveLength(1);
    expect(StyleSheet.flatten(holder?.props.style as never)).toMatchObject({
      alignItems: 'center',
      justifyContent: 'center',
    });
  });

  it('REC-R21: 촬영·전환·플래시·닫기 버튼 접근성 레이블과 44 이상', () => {
    const s = recordStrings.camera;
    const tree = CameraControls(props());
    const labels = [s.recordButtonLabel, s.flipLabel, s.flashLabelOn, recordStrings.common.closeLabel];
    for (const label of labels) {
      const b = byLabel(tree, label);
      expect(b).toBeDefined();
      expect(b?.props.accessibilityRole).toBe('button');
      const style = StyleSheet.flatten(b?.props.style as never) as {
        minWidth?: number;
        minHeight?: number;
        width?: number;
        height?: number;
      };
      expect(style.minWidth ?? style.width ?? 0).toBeGreaterThanOrEqual(touch.min);
      expect(style.minHeight ?? style.height ?? 0).toBeGreaterThanOrEqual(touch.min);
    }
    // 플래시가 켜져 있으면 끄기 레이블, 플래시가 없으면(전면) 버튼이 없다
    expect(byLabel(CameraControls(props({ torch: true })), s.flashLabelOff)).toBeDefined();
    const front = CameraControls(props({ hasTorch: false }));
    expect(byLabel(front, s.flashLabelOn)).toBeUndefined();
    expect(byLabel(front, s.flashLabelOff)).toBeUndefined();
    // 녹화 중에는 전환을 막는다(기존 동작)
    const rec = byLabel(CameraControls(props({ recording: true })), s.flipLabel);
    expect(rec?.props.disabled).toBe(true);
    expect(rec?.props.accessibilityState).toMatchObject({ disabled: true });
    expect(
      byLabel(CameraControls(props({ recording: true })), s.recordButtonLabel)?.props.accessibilityState,
    ).toMatchObject({ busy: true });
  });

  it('REC-R2: 녹화 중 동작 줄이기면 진행 칸 대신 남은 초 숫자', () => {
    const ring = (tree: ReactNode) =>
      findAll(tree, (el) => el.props.importantForAccessibility === 'no-hide-descendants');
    const moving = CameraControls(props({ recording: true, elapsedMs: 1500 }));
    expect(ring(moving)).toHaveLength(1);
    const reduced = CameraControls(props({ recording: true, elapsedMs: 1500, reduceMotion: true }));
    expect(ring(reduced)).toHaveLength(0);
    expect(texts(reduced)).toContain('2');
  });
});
