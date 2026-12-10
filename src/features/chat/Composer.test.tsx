import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, TextInput, useWindowDimensions } from 'react-native';

import { AppButton } from '@/components/ui';
import { control, lightColors, space, touch, typeScale } from '@/src/lib/theme';

import { noteStrings } from '@/src/features/notes';

import { Composer, INPUT_LINE_RATIO } from './Composer';
import { chatStrings as s } from './strings';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(ChallengeCard.test.tsx와 같은 방식).
// 큰 글씨 배율(useContext)과 AppButton의 눌림 반응 훅을 렌더 밖에서 부를 수 있게 바꾼다.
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

// OS 글꼴 배율. 기본은 jest-expo와 같은 2.0이고, #307 기본 배율 테스트에서만 1.0으로 바꾼다.
let mockFontScale = 2;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: mockFontScale }),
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

const composer = () => Composer({ onSend: () => true, onPickPhoto: () => {} });
// [사진]·[쪽지]·[보내기] 세 버튼이 모두 있는 입력 줄(#247, 큰 글씨에서 입력창 폭이 가장 좁은 상태)
const fullComposer = () => Composer({ onSend: () => true, onPickPhoto: () => {}, onNote: () => {} });

describe('Composer', () => {
  it('GRP-R21: 사진 고르기를 넘기지 않으면(빈 1대1 방 첫 메시지) [사진] 버튼이 없다', () => {
    const tree = Composer({ onSend: () => true });
    expect(findAll(tree, (el) => el.type === AppButton && el.props.label === s.photo)).toHaveLength(0);
    expect(findAll(tree, (el) => el.type === AppButton && el.props.label === s.send)).toHaveLength(1);
  });

  it('QUALITY: 보내기 버튼은 accessibilityLabel·role이 있고 높이 44 이상', () => {
    const send = findAll(composer(), (el) => el.type === AppButton && el.props.label === s.send)[0]!;
    expect(send).toBeDefined();
    expect(send.props.variant ?? 'primary').toBe('primary');
    // 작은 화면에서도 입력창 폭을 남기려고 양옆 버튼은 아이콘 없이 글자만 둔다.
    expect(send.props.icon).toBeUndefined();
    const rendered = AppButton(send.props as Parameters<typeof AppButton>[0]) as El;
    expect(rendered.props.accessibilityRole).toBe('button');
    expect(rendered.props.accessibilityLabel).toBe(s.sendLabel);
    const style = StyleSheet.flatten(rendered.props.style as never) as { minHeight?: number };
    expect(style.minHeight ?? 0).toBeGreaterThanOrEqual(touch.min);
  });

  it('SOC-R8: 입력창은 maxFontSizeMultiplier를 가짐', () => {
    const input = findAll(composer(), (el) => el.type === TextInput)[0]!;
    expect(typeof input.props.maxFontSizeMultiplier).toBe('number');
    expect(input.props.accessibilityLabel).toBe(s.inputLabel);
  });

  it('#307: 최종 글씨 배율 1.5 이상(테스트 환경 OS 2.0)이면 입력 안내를 짧게 보인다', () => {
    const input = findAll(fullComposer(), (el) => el.type === TextInput)[0]!;
    expect(input.props.placeholder).toBe(s.inputPlaceholderShort);
    expect(input.props.accessibilityLabel).toBe(s.inputLabel);
  });

  it('#307: 기본 글씨 배율에서는 원래 입력 안내를 보인다', () => {
    mockFontScale = 1;
    try {
      const input = findAll(fullComposer(), (el) => el.type === TextInput)[0]!;
      expect(input.props.placeholder).toBe(s.inputPlaceholder);
    } finally {
      mockFontScale = 2;
    }
  });

  it('디자인: 입력창은 surfaceMuted 바탕·placeholder textMuted·높이 48 이상, 사진 버튼은 secondary·글자만', () => {
    const tree = composer();
    const input = findAll(tree, (el) => el.type === TextInput)[0]!;
    const style = StyleSheet.flatten(input.props.style as never) as { backgroundColor?: string; minHeight?: number };
    expect(style.backgroundColor).toBe(lightColors.surfaceMuted);
    expect(style.minHeight ?? 0).toBeGreaterThanOrEqual(48);
    expect(input.props.placeholderTextColor).toBe(lightColors.textMuted);
    const photo = findAll(tree, (el) => el.type === AppButton && el.props.label === s.photo)[0]!;
    expect(photo.props).toMatchObject({ variant: 'secondary', accessibilityLabel: s.photoLabel });
    expect(photo.props.icon).toBeUndefined();
    expect(photo.props.background).toBeUndefined();
    expect(photo.props.textColor).toBeUndefined();
    expect(photo.props.borderColor).toBeUndefined();
  });

  it('NOTE-R1: 쪽지 열기를 넘기면 [쪽지] 버튼(사진과 같은 모양·글자만)이 있고 누르면 연다, 없으면 버튼이 없다', () => {
    const onNote = jest.fn();
    const note = findAll(
      Composer({ onSend: () => true, onPickPhoto: () => {}, onNote }),
      (el) => el.type === AppButton && el.props.label === noteStrings.button,
    )[0]!;
    expect(note.props).toMatchObject({ variant: 'secondary', accessibilityLabel: noteStrings.buttonLabel });
    expect(note.props.icon).toBeUndefined();
    (note.props.onPress as () => void)();
    expect(onNote).toHaveBeenCalledTimes(1);
    expect(findAll(composer(), (el) => el.type === AppButton && el.props.label === noteStrings.button)).toHaveLength(0);
  });

  it('#247: 입력창 최소 높이가 보내기 버튼 높이와 같다', () => {
    const input = findAll(fullComposer(), (el) => el.type === TextInput)[0]!;
    const style = StyleSheet.flatten(input.props.style as never) as { minHeight?: number };
    expect(style.minHeight).toBe(control.buttonHeight);
  });

  it('#247: 입력 전 입력창은 큰 글씨에서도 안내 글 때문에 여러 줄 높이로 커지지 않는다', () => {
    const input = findAll(fullComposer(), (el) => el.type === TextInput)[0]!;
    const style = StyleSheet.flatten(input.props.style as never) as { maxHeight?: number; lineHeight?: number };
    // 테스트 환경의 OS 글꼴 배율은 2.0(jest-expo), 큰 글씨 모드는 꺼짐(배율 1).
    expect(useWindowDimensions().fontScale).toBe(2);
    // 비어 있으면 높이 상한은 한 줄: 17 × 2.0 × 1.3 + 위아래 여백 12×2 = 68.2 → 69. 안내 글이 세 줄로 접혀도(약 156) 커지지 않는다.
    expect(style.maxHeight).toBe(Math.ceil(typeScale.body.size * 2 * INPUT_LINE_RATIO + 2 * space.md));
    expect(style.maxHeight).toBe(69);
    // iOS 여러 줄 입력창에서 글자·커서가 어긋나지 않게 줄 높이는 주지 않는다.
    expect(style.lineHeight).toBeUndefined();
  });
});
