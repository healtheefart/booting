import { StyleSheet } from 'react-native';
import { isValidElement, type ReactElement, type ReactNode } from 'react';

import { FillBar } from '@/components/fill-bar';
import { AppButton, AppText } from '@/components/ui';
import { ChallengeIconBadge } from '@/src/features/challenges';
import { lightColors, radius, textPairs, touch } from '@/src/lib/theme';

import { ChallengeCard } from './ChallengeCard';
import type { CardView } from './card-view';
import { screenStrings } from './strings';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(emoji-picker.test.tsx와 같은 방식).
// AppButton은 눌림 반응 훅을 쓰므로 훅을 렌더 밖에서 부를 수 있게 바꾼다.
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (init: unknown) => [typeof init === 'function' ? (init as () => unknown)() : init, jest.fn()],
    useEffect: () => undefined,
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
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
  // FillBar는 훅 없는 함수라 직접 불러, 그 결과 요소(막대)를 트리에 대신 넣는다.
  if (el.type === FillBar) return findAll(FillBar(el.props as never), match, out);
  if (match(el)) out.push(el);
  findAll(el.props.children, match, out);
  return out;
}

const view = (over: Partial<CardView> = {}): CardView => ({
  title: '헬스',
  icon: null,
  groupName: '우리 가족',
  typeName: '인증형',
  progress: '달성 40%',
  fill: 0.4,
  today: '오늘 아직 기록 전',
  start: null,
  button: { enabled: true, reason: null },
  uploadLabel: null,
  ...over,
});

const card = (v: CardView) => ChallengeCard({ view: v, onOpen: () => {}, onRecord: () => {} });

describe('ChallengeCard', () => {
  it('CHL: 챌린지 아이콘이 있으면 카드에 그대로 표시', () => {
    const tree = card(view({ icon: '💪' }));
    const badges = findAll(tree, (el) => el.type === ChallengeIconBadge);
    expect(badges).toHaveLength(1);
    expect(badges[0]?.props.icon).toBe('💪');
    // 제목은 아이콘 칸과 따로 그대로 보인다
    expect(findAll(tree, (el) => el.type === AppText && el.props.children === '헬스')).toHaveLength(1);
    // 아이콘이 없으면 칸에 null을 넘겨 아무것도 그리지 않는다
    const none = findAll(card(view()), (el) => el.type === ChallengeIconBadge);
    expect(none).toHaveLength(1);
    expect(none[0]?.props.icon).toBeNull();
    expect(ChallengeIconBadge({ icon: null })).toBeNull();
    // 아이콘 칸은 장식이라 화면 낭독기에서 숨는다(제목·카드 레이블이 읽힘)
    const badge = ChallengeIconBadge({ icon: '💪' }) as El;
    expect(badge.props.accessibilityElementsHidden).toBe(true);
    expect(badge.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(findAll(badge, (el) => el.props.children === '💪')).toHaveLength(1);
  });

  it('CTAB-R10: 카드에 형식 칩(인증형·예산형·누적형)이 보인다', () => {
    const tree = card(view({ typeName: '예산형' }));
    const labels = findAll(tree, (el) => el.type === AppText && el.props.children === '예산형');
    expect(labels).toHaveLength(1);
    expect(labels[0]?.props.accessibilityElementsHidden).not.toBe(true);
    expect(labels[0]?.props.color).toBe(lightColors.textMuted);
    // 칩 틀: surfaceMuted 바탕 알약, 화면 낭독기에서 숨기지 않는다
    const chips = findAll(tree, (el) => {
      const kids = Array.isArray(el.props.children) ? el.props.children : [el.props.children];
      return kids.some((c) => c === labels[0]);
    });
    expect(chips).toHaveLength(1);
    const chip = StyleSheet.flatten(chips[0]!.props.style as never) as {
      backgroundColor?: string;
      borderRadius?: number;
    };
    expect(chip.backgroundColor).toBe(lightColors.surfaceMuted);
    expect(chip.borderRadius).toBe(radius.pill);
    expect(chips[0]!.props.importantForAccessibility).not.toBe('no-hide-descendants');
  });

  it('QUALITY: 챌린지 카드의 기록 버튼은 accessibilityLabel·role이 있고 높이 44 이상', () => {
    const buttons = findAll(card(view()), (el) => el.type === AppButton);
    expect(buttons).toHaveLength(1);
    const button = buttons[0]!;
    expect(button.props.accessibilityLabel).toBe(screenStrings.recordLabel('헬스'));
    // 가장 먼저 눈에 띄는 주 버튼, 기록 아이콘
    expect(button.props.variant ?? 'primary').toBe('primary');
    expect(button.props.icon).toBe('record');
    // AppButton이 그리는 실제 누름 요소의 역할·레이블·높이
    const rendered = AppButton(button.props as Parameters<typeof AppButton>[0]) as El;
    expect(rendered.props.accessibilityRole).toBe('button');
    expect(rendered.props.accessibilityLabel).toBe(screenStrings.recordLabel('헬스'));
    const style = StyleSheet.flatten(rendered.props.style as never) as { minHeight?: number };
    expect(style.minHeight ?? 0).toBeGreaterThanOrEqual(touch.min);
  });

  it('디자인: 쌓인 양 막대는 진행률 숫자보다 위에 있고 화면 낭독기에서 숨긴다', () => {
    const tree = card(view({ fill: 0.4 }));
    const order: string[] = [];
    findAll(tree, (el) => {
      if (el.props.testID === 'fill-bar') order.push('bar');
      if (el.props.children === '달성 40%') order.push('number');
      return false;
    });
    expect(order).toEqual(['bar', 'number']);
    const bar = findAll(tree, (el) => el.props.testID === 'fill-bar')[0]!;
    expect(bar.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(bar.props.accessibilityElementsHidden).toBe(true);
    const fill = findAll(bar, (el) => el.props.testID === 'fill-bar-value')[0]!;
    expect((StyleSheet.flatten(fill.props.style as never) as { width?: string }).width).toBe('40%');
  });

  it('CTAB-R8: "올리는 중"은 기록 버튼을 덮지 않고 버튼 위 흐름에 놓인다', () => {
    const tree = card(view({ uploadLabel: '올리는 중' }));
    const order: string[] = [];
    findAll(tree, (el) => {
      const wrapper = Array.isArray(el.props.children) ? el.props.children : [el.props.children];
      if (wrapper.some((c) => isValidElement<{ children?: ReactNode }>(c) && c.props.children === '올리는 중')) {
        const box = StyleSheet.flatten(el.props.style as never) as { position?: string } | undefined;
        expect(box?.position).not.toBe('absolute');
      }
      if (el.props.children === '올리는 중') {
        order.push('upload');
        const style = StyleSheet.flatten(el.props.style as never) as { position?: string } | undefined;
        expect(style?.position).not.toBe('absolute');
      }
      if (el.type === AppButton) order.push('button');
      return false;
    });
    expect(order).toEqual(['upload', 'button']);
  });

  it('M10: 맨 위 큰 카드(옅은 파랑 면)의 글자·아이콘 칸 색은 textPairs 조합만 쓴다', () => {
    const tree = ChallengeCard({
      view: view({ uploadLabel: '올리는 중', icon: '💪' }),
      onOpen: () => {},
      onRecord: () => {},
      featured: true,
    });
    const upload = findAll(tree, (el) => el.type === AppText && el.props.children === '올리는 중')[0]!;
    const fg = upload.props.color;
    const allowed = textPairs.filter(([, bg]) => bg === 'tintBlue').map(([f]) => lightColors[f]);
    expect(allowed).toContain(fg);
    // 아이콘 칸은 면과 같은 색이 되지 않게 면 위 바탕(surface)을 쓴다
    const badge = findAll(tree, (el) => el.type === ChallengeIconBadge)[0]!;
    expect(badge.props.onTint).toBe(true);
    const drawn = ChallengeIconBadge({ icon: '💪', onTint: true }) as El;
    const bg = (StyleSheet.flatten(drawn.props.style as never) as { backgroundColor?: string }).backgroundColor;
    expect(bg).toBe(lightColors.surface);
  });
});
