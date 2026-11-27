import { olderCursor, resyncSince } from './cursor';
import { mergeMessages, type ChatMessage } from './message-cache';

const msg = (id: string, created_at: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  group_id: 'g',
  sender_id: 'u1',
  type: 'text',
  body: id,
  ref_type: null,
  ref_id: null,
  created_at,
  ...extra,
});

describe('cursor', () => {
  it('CHAT-R3: resyncSince는 pending·failed를 건너뜀', () => {
    const list = mergeMessages(
      [],
      [
        msg('p', '2026-11-26T03:00:00.000Z', { status: 'pending' }),
        msg('f', '2026-11-26T02:30:00.000Z', { status: 'failed' }),
        msg('s', '2026-11-26T02:10:00.000Z', { status: 'sent' }),
        msg('a', '2026-11-26T02:00:00.000+00:00'),
      ],
    );
    expect(resyncSince(list)).toBe('2026-11-26T02:10:00.000Z');
    // 정렬되지 않은 목록이어도 같은 답
    expect(resyncSince([...list].reverse())).toBe('2026-11-26T02:10:00.000Z');
    expect(resyncSince([msg('p', '2026-11-26T03:00:00.000Z', { status: 'pending' })])).toBeNull();
    expect(resyncSince([])).toBeNull();
  });

  it('CHAT-R4: 같은 created_at이면 id로 커서 순서가 정해짐', () => {
    const t = '2026-11-26T01:00:00.000001+00:00';
    const list = mergeMessages(
      [],
      [
        msg('b', t),
        msg('a', t),
        msg('c', '2026-11-26T02:00:00Z'),
        msg('x', '2026-11-25T00:00:00Z', { status: 'failed' }),
      ],
    );
    // 가장 오래된 서버 행: 같은 시각이면 id가 작은 쪽
    expect(olderCursor(list)).toEqual({ created_at: t, id: 'a' });
    // 정렬되지 않은 목록이어도 같은 답
    expect(olderCursor([...list].reverse())).toEqual({ created_at: t, id: 'a' });
    expect(olderCursor([msg('p', t, { status: 'pending' })])).toBeNull();
    expect(olderCursor([])).toBeNull();
  });
});
