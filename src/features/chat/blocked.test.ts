import type { ChatMessage } from './message-cache';
import type { MessagePages } from './message-pages';
import { applyBlockedSender, chatBlockKeep, realtimeBlockAction, setChatSenderBlocked } from './blocked';
import { chatKeys } from './queryKeys';
import { quoteView } from './reply';
import { chatStrings as s } from './strings';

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

describe('setChatSenderBlocked 답장 미리보기', () => {
  it('CHAT-R19: 차단하면 이미 보이던 붙은 메시지도 바로 "볼 수 없는 메시지예요"', () => {
    // 미리보기 캐시(chat_messages view에서 읽은 붙은 메시지)와 채팅 캐시를 키별로 둔다
    const store = new Map<string, unknown>([
      [JSON.stringify(chatKeys.messages('g1')), { pages: [[]], pageParams: [null] } satisfies MessagePages],
      [JSON.stringify(chatKeys.replyMessages('g1', ['m1', 'm2'])), [msg('m1', 'u2'), msg('m2', 'u3')]],
    ]);
    const qc = {
      setQueriesData: (filter: { queryKey: readonly unknown[] }, fn: (d: unknown) => unknown) => {
        for (const [k, v] of store) {
          const key = JSON.parse(k) as unknown[];
          if (filter.queryKey.every((part, i) => key[i] === part)) store.set(k, fn(v));
        }
        return [];
      },
    };
    const previews = () => store.get(JSON.stringify(chatKeys.replyMessages('g1', ['m1', 'm2']))) as ChatMessage[];
    const view = (id: string) =>
      quoteView(
        { kind: 'message', id },
        { message: (x) => previews().find((m) => m.id === x) ?? null, record: () => undefined, nameOf: () => '엄마' },
      );
    expect(view('m1')).toMatchObject({ state: 'ok', name: '엄마', line: 'x' });

    setChatSenderBlocked(qc as never, 'u2', true);
    expect(view('m1')).toEqual({ state: 'hidden', text: s.quoteHiddenMessage });
    expect(JSON.stringify(view('m1'))).not.toContain('엄마');
    // 다른 사람의 것은 그대로
    expect(view('m2')).toMatchObject({ state: 'ok' });

    // 차단을 풀면 다시 보인다
    setChatSenderBlocked(qc as never, 'u2', false);
    expect(view('m1')).toMatchObject({ state: 'ok', name: '엄마' });
  });
});
