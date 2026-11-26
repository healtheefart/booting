import { mergeMessages, removeMessage, setStatus, type ChatMessage } from './message-cache';

const G = '44444444-4444-4444-8444-444444444444';

const msg = (id: string, created_at: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  group_id: G,
  sender_id: 'u1',
  type: 'text',
  body: id,
  ref_type: null,
  ref_id: null,
  created_at,
  ...extra,
});

describe('mergeMessages', () => {
  it('CHAT-R1: pending 메시지를 앞에 넣음', () => {
    const list = [msg('a', '2026-11-26T01:00:00.000+00:00'), msg('b', '2026-11-26T00:00:00.000+00:00')];
    const pending = msg('p', '2026-11-26T02:00:00.000Z', { status: 'pending' });

    const next = mergeMessages(list, [pending]);

    expect(next.map((m) => m.id)).toEqual(['p', 'a', 'b']);
    expect(next[0]!.status).toBe('pending');
    // 원래 목록은 바꾸지 않는다
    expect(list.map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('CHAT-R3: Realtime 이벤트가 낙관적 메시지보다 먼저 와도 1건으로 합쳐지고 sent', () => {
    const server = msg('p', '2026-11-26T02:00:00.123456+00:00');
    const optimistic = msg('p', '2026-11-26T01:59:59.000Z', { status: 'pending' });

    // Realtime이 먼저 오고 낙관적 메시지가 나중에 들어와도
    const late = mergeMessages(mergeMessages([], [server]), [optimistic]);
    expect(late).toHaveLength(1);
    expect(late[0]).toEqual({ ...server, status: 'sent' });

    // 낙관적 메시지 뒤에 서버 행이 와도
    const normal = mergeMessages(mergeMessages([], [optimistic]), [server]);
    expect(normal).toHaveLength(1);
    expect(normal[0]).toEqual({ ...server, status: 'sent' });

    // 실패했던 메시지를 다시 보내면 pending으로 바뀐다
    const failed = setStatus([optimistic], 'p', 'failed');
    expect(mergeMessages(failed, [optimistic])[0]!.status).toBe('pending');
  });

  it('CHAT-R3: 기기 시각으로 sent가 된 메시지는 어느 순서로 합쳐도 서버 행으로 바뀐다', () => {
    const server = msg('p', '2026-11-26T02:00:00.123456+00:00');
    const local = msg('p', '2026-11-26T01:59:59.000Z', { status: 'sent', clientTime: true });
    expect(mergeMessages([local], [server])).toEqual([{ ...server, status: 'sent' }]);
    expect(mergeMessages([server], [local])).toEqual([{ ...server, status: 'sent' }]);
  });

  it('CHAT-R4: 같은 시각이면 id 내림차순, 마이크로초까지 비교', () => {
    const list = mergeMessages(
      [],
      [
        msg('a', '2026-11-26T01:00:00.000001+00:00'),
        msg('c', '2026-11-26T01:00:00.000002+00:00'),
        msg('b', '2026-11-26T01:00:00.000001+00:00'),
        msg('d', '2026-11-26T01:00:00+00:00'),
      ],
    );
    expect(list.map((m) => m.id)).toEqual(['c', 'b', 'a', 'd']);
  });
});

describe('setStatus·removeMessage', () => {
  it('CHAT-R2: 실패 시 failed, 다시 보내기에서 23505는 성공', () => {
    const list = [msg('p', '2026-11-26T02:00:00.000Z', { status: 'pending' }), msg('a', '2026-11-26T01:00:00Z')];
    const failed = setStatus(list, 'p', 'failed');
    expect(failed.map((m) => m.status)).toEqual(['failed', undefined]);
    expect(setStatus(failed, 'p', 'sent')[0]!.status).toBe('sent');
    // 없는 id는 그대로
    expect(setStatus(list, 'zzz', 'failed')).toEqual(list);
  });

  it('CHAT-R2: 삭제는 로컬 목록에서만 뺌', () => {
    const list = [msg('p', '2026-11-26T02:00:00.000Z', { status: 'failed' }), msg('a', '2026-11-26T01:00:00Z')];
    expect(removeMessage(list, 'p').map((m) => m.id)).toEqual(['a']);
    expect(list).toHaveLength(2);
  });
});
