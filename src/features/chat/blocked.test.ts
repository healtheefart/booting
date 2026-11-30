import type { ChatMessage } from './message-cache';
import type { MessagePages } from './message-pages';
import { applyBlockedSender, chatBlockKeep, realtimeBlockAction, setChatSenderBlocked } from './blocked';

// social index가 끌어오는 네이티브 모듈은 가짜로 바꾼다(순수 함수만 쓴다).
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const msg = (id: string, sender: string | null, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  group_id: 'g',
  sender_id: sender,
  type: sender ? 'text' : 'system',
  body: 'x',
  ref_type: null,
  ref_id: null,
  created_at: '2026-12-01T00:00:00Z',
  ...extra,
});

describe('applyBlockedSender', () => {
  it('SOC-R12: 차단·해제한 사람의 메시지만 모든 페이지에서 접고 편다', () => {
    const data: MessagePages = {
      pages: [[msg('m1', 'u2'), msg('m2', 'u3')], [msg('m0', 'u2')]],
      pageParams: [null, { created_at: 't', id: 'm1' }],
    };
    const blocked = applyBlockedSender(data, 'u2', true)!;
    expect(blocked.pages.flat().map((m) => [m.id, m.is_blocked_sender ?? false])).toEqual([
      ['m1', true],
      ['m2', false],
      ['m0', true],
    ]);
    expect(blocked.pageParams).toBe(data.pageParams);
    const back = applyBlockedSender(blocked, 'u2', false)!;
    expect(back.pages.flat().map((m) => m.is_blocked_sender ?? false)).toEqual([false, false, false]);
    expect(applyBlockedSender(undefined, 'u2', true)).toBeUndefined();
  });
});

describe('realtimeBlockAction', () => {
  it('SOC-R12: Realtime 메시지는 내 차단 목록으로 is_blocked_sender를 붙인다', () => {
    const blocked = new Set(['u2']);
    expect(realtimeBlockAction(msg('m1', 'u2'), blocked)).toEqual({
      kind: 'add',
      message: { ...msg('m1', 'u2'), is_blocked_sender: true },
    });
    expect(realtimeBlockAction(msg('m2', 'u3'), blocked)).toEqual({
      kind: 'add',
      message: { ...msg('m2', 'u3'), is_blocked_sender: false },
    });
  });

  it('SOC-R12: 차단한 사람이 있으면 시스템 메시지(활동 소식)는 서버에서 다시 받아 판정한다', () => {
    expect(realtimeBlockAction(msg('s1', null), new Set(['u2']))).toEqual({ kind: 'resync' });
    expect(realtimeBlockAction(msg('s1', null), new Set())).toEqual({
      kind: 'add',
      message: { ...msg('s1', null), is_blocked_sender: false },
    });
  });
});

describe('setChatSenderBlocked', () => {
  it('SOC-R12: 모든 그룹의 채팅 캐시(chat, messages 접두어)를 고친다', () => {
    expect(chatBlockKeep).toEqual([['chat', 'messages']]);
    const data: MessagePages = { pages: [[msg('m1', 'u2')]], pageParams: [null] };
    const calls: { filter: unknown; out: MessagePages | undefined }[] = [];
    const qc = {
      setQueriesData: (filter: unknown, fn: (d: MessagePages | undefined) => MessagePages | undefined) => {
        calls.push({ filter, out: fn(data) });
        return [];
      },
    };
    setChatSenderBlocked(qc as never, 'u2', true);
    expect(calls[0]!.filter).toEqual({ queryKey: ['chat', 'messages'] });
    expect(calls[0]!.out!.pages[0]![0]!.is_blocked_sender).toBe(true);
  });
});
