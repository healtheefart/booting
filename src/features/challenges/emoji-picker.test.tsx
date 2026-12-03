// eslint-disable-next-line no-restricted-imports -- 렌더 결과에서 RN Text 요소를 찾는 용도(화면 코드가 아니다)
import { Platform, StyleSheet, Text } from 'react-native';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { EmojiKeyboard } from 'rn-emoji-keyboard';

import { EmojiPickerField } from './emoji-picker';

// 고르기 목록을 연 상태(open = true)로 컴포넌트 함수를 직접 부른다. 렌더러 없이 요소 트리만 본다.
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (initial: unknown) => [initial === false ? true : initial, jest.fn()],
}));
jest.mock('rn-emoji-keyboard', () => ({ EmojiKeyboard: () => null, ko: {} }));

function findByType(node: ReactNode, type: unknown): ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findByType(child, type);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  if (node.type === type) return node as ReactElement<Record<string, unknown>>;
  return findByType(node.props.children, type);
}

function pickerProps() {
  const tree = EmojiPickerField({ value: null, onChange: () => {} });
  return findByType(tree, EmojiKeyboard)?.props;
}

describe('이모지 고르기 목록 글꼴', () => {
  afterEach(() => jest.restoreAllMocks());

  it('CHL-R14: Android 8.1 이하에서는 목록에도 포함한 이모지 글꼴을 넘긴다', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(26);
    expect(pickerProps()?.emojiFontFamily).toBe('NotoColorEmoji');
  });

  it('CHL-R14: Android 9 이상과 iOS에서는 시스템 글꼴을 쓴다', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(34);
    expect(pickerProps()?.emojiFontFamily).toBeUndefined();
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue('17.0');
    expect(pickerProps()?.emojiFontFamily).toBeUndefined();
  });
});

describe('이모지 칸 라벨(C-210)', () => {
  const labelOf = (tree: ReactNode): string | null => {
    if (typeof tree === 'string') return tree;
    if (Array.isArray(tree)) {
      for (const c of tree) {
        const f = labelOf(c);
        if (f) return f;
      }
      return null;
    }
    if (!isValidElement<{ children?: ReactNode }>(tree)) return null;
    return labelOf(tree.props.children);
  };

  it('C-210: 라벨을 넘기지 않으면 "아이콘 (선택)", 넘기면 그 라벨', () => {
    expect(labelOf(EmojiPickerField({ value: null, onChange: () => {} }))).toBe('아이콘 (선택)');
    expect(labelOf(EmojiPickerField({ value: null, onChange: () => {}, label: '이모지 (선택)' }))).toBe(
      '이모지 (선택)',
    );
  });
});

describe('rn-emoji-keyboard 패치(patches/)', () => {
  // 패키지의 컴파일본(lib/commonjs)은 타입 선언이 없어 requireActual로 읽는다
  const { SingleEmoji } = jest.requireActual<{ SingleEmoji: unknown }>(
    'rn-emoji-keyboard/lib/commonjs/components/SingleEmoji',
  );
  type CellProps = {
    item: { emoji: string; name: string; v: string };
    emojiSize: number;
    index: number;
    onPress: () => void;
    onLongPress: () => void;
    emojiFontFamily?: string;
  };
  const cell = (extra: Partial<CellProps>) => {
    const render = (SingleEmoji as unknown as { type: (p: CellProps) => ReactElement<{ children?: ReactNode }> }).type;
    const tree = render({
      item: { emoji: '🥰', name: 'smiling face with hearts', v: '11.0' },
      emojiSize: 28,
      index: 0,
      onPress: () => {},
      onLongPress: () => {},
      ...extra,
    });
    // TouchableOpacity > View > Text
    const text = findByType(tree.props.children, Text);
    return StyleSheet.flatten(text?.props.style as never) as { fontFamily?: string; fontSize: number };
  };

  it('CHL-R14: 이모지 칸은 받은 글꼴을 쓰고, 안 받으면 시스템 글꼴 그대로다', () => {
    expect(cell({ emojiFontFamily: 'NotoColorEmoji' })).toMatchObject({ fontFamily: 'NotoColorEmoji', fontSize: 28 });
    expect(cell({}).fontFamily).toBeUndefined();
  });
});
