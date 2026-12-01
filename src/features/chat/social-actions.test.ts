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
  it('SOC-R1: 서버에 저장된 메시지만 리액션·댓글 대상이다(보내는 중·실패는 제외)', () => {
    expect(socialMessageIds([msg('a'), msg('b', 'pending'), msg('c', 'failed'), msg('d', 'sent')])).toEqual(['a', 'd']);
  });
});

describe('socialAccessibility', () => {
  it('SOC-R1: 동작이 없으면(보내는 중 등) 아무것도 더하지 않는다', () => {
    expect(socialAccessibility(undefined)).toEqual({});
  });
  it('SOC-R1, R2: [반응 남기기]·[댓글 보기] 접근성 동작을 이름에 맞게 실행한다', () => {
    const onReact = jest.fn();
    const onComments = jest.fn();
    const a = socialAccessibility({ onReact, onComments });
    expect(a.accessibilityActions).toEqual([
      { name: 'react', label: '반응 남기기' },
      { name: 'comments', label: '댓글 보기' },
    ]);
    a.onAccessibilityAction?.({ nativeEvent: { actionName: 'react' } } as never);
    a.onAccessibilityAction?.({ nativeEvent: { actionName: 'comments' } } as never);
    a.onAccessibilityAction?.({ nativeEvent: { actionName: 'other' } } as never);
    expect(onReact).toHaveBeenCalledTimes(1);
    expect(onComments).toHaveBeenCalledTimes(1);
  });

  it('SOC-R5, R6: 남의 메시지는 [신고·차단] 접근성 동작으로 길게 누르기 메뉴를 연다', () => {
    const onMenu = jest.fn();
    const a = socialAccessibility({ onReact: jest.fn(), onComments: jest.fn(), onMenu });
    expect(a.accessibilityActions).toEqual([
      { name: 'react', label: '반응 남기기' },
      { name: 'comments', label: '댓글 보기' },
      { name: 'menu', label: '신고·차단' },
    ]);
    a.onAccessibilityAction?.({ nativeEvent: { actionName: 'menu' } } as never);
    expect(onMenu).toHaveBeenCalledTimes(1);
  });
});
