import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { Image } from 'react-native';

import { Avatar } from './avatar';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다. useState는 처음 값을 그대로 돌려준다.
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return { ...actual, useState: (init: unknown) => [init, jest.fn()] };
});

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

function allStrings(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => allStrings(n, out));
  else if (node && typeof node === 'object') Object.values(node).forEach((v) => allStrings(v, out));
  return out;
}

describe('Avatar', () => {
  it('M10: 아바타 사진 주소는 접근성 레이블에 들어가지 않는다', () => {
    const uri = 'https://signed.example/avatars/u1.jpg?token=abc';
    const el = Avatar({ name: '민지', label: '민지 프로필 사진', uri }) as El;
    expect(isValidElement(el)).toBe(true);
    expect(el.type).toBe(Image);
    expect(el.props.accessibilityLabel).toBe('민지 프로필 사진');
    // 주소는 그림 source에만 있고 다른 속성(레이블, 힌트 등)에는 없다.
    const { source, ...rest } = el.props;
    expect(source).toEqual({ uri });
    expect(allStrings(rest).some((s) => s.includes(uri))).toBe(false);
  });
});
