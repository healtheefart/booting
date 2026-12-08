import { isValidElement, type ReactElement, type ReactNode } from 'react';

import { AppButton, AppText } from '@/components/ui';
import { RpcError } from '@/src/features/groups';

import { OpenDirectButton } from './OpenDirectButton';
import { ensureDirectRoom, findDirectRoom } from './queries';
import { directStrings as s } from './strings';

// groups·social index가 끌어오는 네이티브 저장소는 가짜로 바꾼다.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다. useState는 넣은 값으로 고정하고 바꾸기는 기록만 한다.
const mockSetState = jest.fn();
let mockStateOverride: unknown[] = [];
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  let i = 0;
  return {
    ...actual,
    useState: (init: unknown) => {
      const v = mockStateOverride.length > 0 ? mockStateOverride[i++ % mockStateOverride.length] : init;
      return [v, mockSetState];
    },
    useContext: () => 1,
    useSyncExternalStore: (_s: unknown, get: () => unknown) => get(),
  };
});
const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
jest.mock('./queries', () => ({
  findDirectRoom: jest.fn(async () => null),
  ensureDirectRoom: jest.fn(async () => 'd-new'),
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

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  jest.clearAllMocks();
  mockStateOverride = [];
});

function render(onOpenRoom = jest.fn(), onOpenEmpty = jest.fn()) {
  const tree = OpenDirectButton({ otherId: 'u2', name: '엄마', onOpenRoom, onOpenEmpty }) as El;
  const button = findAll(tree, (el) => el.type === AppButton)[0]!;
  return { tree, button, onOpenRoom, onOpenEmpty };
}

describe('OpenDirectButton', () => {
  it('GRP-R21: 버튼 이름은 "1대1 채팅", 접근성 레이블에 상대 이름', () => {
    const { button } = render();
    expect(button.props).toMatchObject({ label: s.open, accessibilityLabel: s.openLabel('엄마') });
  });

  it('GRP-R21: 방이 있으면 그 방으로 간다', async () => {
    (findDirectRoom as jest.Mock).mockResolvedValueOnce('d1');
    const { button, onOpenRoom, onOpenEmpty } = render();
    (button.props.onPress as () => void)();
    await flush();
    expect(findDirectRoom).toHaveBeenCalledWith(mockClient, 'u2');
    expect(onOpenRoom).toHaveBeenCalledWith('d1');
    expect(onOpenEmpty).not.toHaveBeenCalled();
  });

  it('GRP-R21: 방이 없으면 빈 방 화면으로 가고 첫 보내기 전까지 ensure를 부르지 않는다', async () => {
    const { button, onOpenRoom, onOpenEmpty } = render();
    (button.props.onPress as () => void)();
    await flush();
    expect(onOpenEmpty).toHaveBeenCalledWith('u2');
    expect(onOpenRoom).not.toHaveBeenCalled();
    expect(ensureDirectRoom).not.toHaveBeenCalled();
  });

  it('찾기에 실패하면 문구를 보이고 이동하지 않는다', async () => {
    (findDirectRoom as jest.Mock).mockRejectedValueOnce(new RpcError('not_authenticated'));
    const { button, onOpenRoom, onOpenEmpty } = render();
    (button.props.onPress as () => void)();
    await flush();
    expect(onOpenRoom).not.toHaveBeenCalled();
    expect(onOpenEmpty).not.toHaveBeenCalled();
    expect(mockSetState).toHaveBeenCalledWith('잠시 뒤에 다시 해 주세요.');
  });

  it('오류 문구가 있으면 알림 역할로 보이고, 찾는 동안에는 버튼을 끈다', () => {
    mockStateOverride = ['오류', true];
    const { tree, button } = render();
    const alert = findAll(tree, (el) => el.type === AppText)[0]!;
    expect(alert.props).toMatchObject({ accessibilityRole: 'alert', children: '오류' });
    expect(button.props.disabled).toBe(true);
  });
});
