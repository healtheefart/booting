import { isValidElement, type ReactElement, type ReactNode } from 'react';

import { AppText, SwitchRow } from '@/components/ui';

import { NotifySettings } from './NotifySettings';
import { notifySettingsStrings as s } from './strings';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(NotificationsOffBanner.test.tsx와 같은 방식).
type Hook = {
  chat: boolean;
  challenge: boolean;
  note: boolean;
  ready: boolean;
  failed: boolean;
  set: jest.Mock<Promise<void>, [unknown]>;
};
let mockHook: Hook;
jest.mock('./hooks', () => ({ useNotifySettings: () => mockHook }));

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

const hook = (over: Partial<Hook> = {}): Hook => ({
  chat: true,
  challenge: true,
  note: true,
  ready: true,
  failed: false,
  set: jest.fn(async (_p: unknown) => undefined),
  ...over,
});

const switches = () => findAll(NotifySettings() as El, (el) => el.type === SwitchRow);
const alerts = () =>
  findAll(NotifySettings() as El, (el) => el.type === AppText && el.props.accessibilityRole === 'alert');

describe('NotifySettings', () => {
  it('SOC-R15: 스위치 3개(채팅·챌린지·쪽지 알림)를 보인다', () => {
    mockHook = hook({ challenge: false });
    const rows = switches();
    expect(rows.map((r) => [r.props.label, r.props.accessibilityLabel, r.props.value])).toEqual([
      ['채팅 알림', '채팅 알림', true],
      ['챌린지 알림', '챌린지 알림', false],
      ['쪽지 알림', '쪽지 알림', true],
    ]);
    // 행 전체가 스위치 역할(SwitchRow가 준다)
    const tree = SwitchRow(rows[0]!.props as never) as El;
    expect(tree.props.accessibilityRole).toBe('switch');
    expect(alerts()).toHaveLength(0);
  });

  it('SOC-R15: 누르면 바뀐 칸만 set으로 보낸다', () => {
    mockHook = hook();
    const [chat, challenge, note] = switches();
    (chat!.props.onValueChange as (v: boolean) => void)(false);
    expect(mockHook.set).toHaveBeenLastCalledWith({ chat: false });
    (challenge!.props.onValueChange as (v: boolean) => void)(false);
    expect(mockHook.set).toHaveBeenLastCalledWith({ challenge: false });
    (note!.props.onValueChange as (v: boolean) => void)(false);
    expect(mockHook.set).toHaveBeenLastCalledWith({ note: false });
  });

  it('SOC-R15: 저장 실패를 삼켜 거부가 남지 않는다', async () => {
    const set = jest.fn(async (_p: unknown): Promise<void> => {
      throw new Error('offline');
    });
    mockHook = hook({ set });
    const [chat] = switches();
    // 값 되돌림은 훅(hooks.test.ts)이 맡는다. 화면은 실패를 삼키기만 한다.
    expect(() => (chat!.props.onValueChange as (v: boolean) => void)(false)).not.toThrow();
    await Promise.resolve();
    expect(set).toHaveBeenCalledWith({ chat: false });
  });

  it('SOC-R15: failed면 저장 실패 안내를 띄운다', () => {
    mockHook = hook({ failed: true });
    const shown = alerts();
    expect(shown).toHaveLength(1);
    expect(shown[0]!.props.children).toBe(s.saveFailed);
    expect(s.saveFailed).toBe('저장하지 못했어요. 잠시 뒤에 다시 해 주세요.');
  });

  it('SOC-R15: 설정을 읽기 전에는 스위치를 누를 수 없다', () => {
    mockHook = hook({ ready: false });
    expect(switches().every((r) => r.props.disabled === true)).toBe(true);
  });
});
