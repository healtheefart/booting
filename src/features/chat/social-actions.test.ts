import { socialAccessibility, socialMessageIds } from './social-actions';
import type { ChatMessage } from './message-cache';

jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const msg = (id: string, status?: ChatMessage['status']): ChatMessage => ({
  id,
  group_id: 'g',
  sender_id: 'u',
  type: 'text',
  body: 'x',
  ref_type: null,
  ref_id: null,
  created_at: '2026-11-25T01:00:00Z',
  ...(status ? { status } : {}),
});

describe('socialMessageIds', () => {
  it('SOC-R1: 서버에 저장된 메시지만 리액션 대상이다(보내는 중·실패는 제외)', () => {
    expect(socialMessageIds([msg('a'), msg('b', 'pending'), msg('c', 'failed'), msg('d', 'sent')])).toEqual(['a', 'd']);
  });
});

describe('socialAccessibility', () => {
  it('SOC-R1: 동작이 없으면(보내는 중 등) 아무것도 더하지 않는다', () => {
    expect(socialAccessibility(undefined)).toEqual({});
  });
  it('SOC-R1: [반응 남기기] 접근성 동작을 이름에 맞게 실행한다', () => {
    const onReact = jest.fn();
    const a = socialAccessibility({ onReact });
    expect(a.accessibilityActions).toEqual([{ name: 'react', label: '반응 남기기' }]);
    a.onAccessibilityAction?.({ nativeEvent: { actionName: 'react' } } as never);
    a.onAccessibilityAction?.({ nativeEvent: { actionName: 'other' } } as never);
    expect(onReact).toHaveBeenCalledTimes(1);
  });

  it('SOC-R5, R6: 남의 메시지는 [신고·차단] 접근성 동작으로 길게 누르기 메뉴를 연다', () => {
    const onMenu = jest.fn();
    const a = socialAccessibility({ onReact: jest.fn(), onMenu });
    expect(a.accessibilityActions).toEqual([
      { name: 'react', label: '반응 남기기' },
      { name: 'menu', label: '신고·차단' },
    ]);
    a.onAccessibilityAction?.({ nativeEvent: { actionName: 'menu' } } as never);
    expect(onMenu).toHaveBeenCalledTimes(1);
  });

  it('CHAT-R19: [답장] 메뉴는 스크린 리더 동작으로도 고를 수 있음', () => {
    const onReply = jest.fn();
    const onMenu = jest.fn();
    // 내 메시지·안내 메시지: [반응 남기기]·[답장]
    const mine = socialAccessibility({ onReact: jest.fn(), onReply });
    expect(mine.accessibilityActions).toEqual([
      { name: 'react', label: '반응 남기기' },
      { name: 'reply', label: '답장' },
    ]);
    mine.onAccessibilityAction?.({ nativeEvent: { actionName: 'reply' } } as never);
    expect(onReply).toHaveBeenCalledTimes(1);
    // 남의 메시지: [답장]과 [신고·차단]이 함께
    const other = socialAccessibility({ onReact: jest.fn(), onReply, onMenu });
    expect(other.accessibilityActions?.map((a) => a.name)).toEqual(['react', 'reply', 'menu']);
    other.onAccessibilityAction?.({ nativeEvent: { actionName: 'reply' } } as never);
    expect(onReply).toHaveBeenCalledTimes(2);
    expect(onMenu).not.toHaveBeenCalled();
  });
});
