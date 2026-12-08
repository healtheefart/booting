import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchNoteDetails, noteRefsOf, replyVideoPaths } from './queries';
import { noteKeys } from './queryKeys';

const N1 = '11111111-1111-4111-8111-111111111111';
const N2 = '22222222-2222-4222-8222-222222222222';

function fakeClient(tables: Record<string, unknown[]>, errors: Record<string, unknown> = {}) {
  const calls: { table: string; columns: string; column: string; ids: string[] }[] = [];
  const client = {
    from: (table: string) => ({
      select: (columns: string) => ({
        in: async (column: string, ids: string[]) => {
          calls.push({ table, columns, column, ids });
          return errors[table] ? { data: null, error: errors[table] } : { data: tables[table] ?? [], error: null };
        },
      }),
    }),
  } as unknown as SupabaseClient;
  return { client, calls };
}

describe('noteRefsOf', () => {
  it('CHAT-R16: note·note_reply 메시지의 쪽지 id와 답장 메시지 id를 겹치지 않게 정렬해 모은다', () => {
    const refs = noteRefsOf([
      { id: 'm3', type: 'note_reply', note_id: N2 },
      { id: 'm1', type: 'text' },
      { id: 'm2', type: 'note', note_id: N2 },
      { id: 'm4', type: 'note', note_id: N1 },
      { id: 'm0', type: 'note_reply', note_id: N1 },
    ]);
    expect(refs).toEqual({ noteIds: [N1, N2], replyIds: ['m0', 'm3'] });
  });

  it('CHAT-R16: 쿼리 키에 쪽지 묶음과 답장 메시지 묶음이 들어가 답장이 오면 키가 바뀐다', () => {
    const before = noteKeys.details('g1', [N1], []);
    const after = noteKeys.details('g1', [N1], ['m9']);
    expect(before).not.toEqual(after);
    expect(after.slice(0, 2)).toEqual([...noteKeys.all, 'details']);
  });
});

describe('fetchNoteDetails', () => {
  it('CHAT-R16: 여러 쪽지를 표마다 한 번씩만 읽어 받는 사람별 상태를 묶는다', async () => {
    const { client, calls } = fakeClient({
      notes: [
        { id: N1, sender_id: 'u1', audience: 'all', expires_at: '2026-12-09T00:00:00+00:00', body: '뭐해요?' },
        { id: N2, sender_id: 'u2', audience: 'direct', expires_at: '2026-12-09T01:00:00+00:00', body: '밥 먹었어?' },
      ],
      note_recipients: [
        { note_id: N1, recipient_id: 'u2', replied_at: null, video_path: null, memo: null },
        {
          note_id: N1,
          recipient_id: 'u3',
          replied_at: '2026-12-08T03:00:00+00:00',
          video_path: 'g/notes/x.mp4',
          memo: '산책',
        },
      ],
    });
    const r = await fetchNoteDetails(client, [N1, N2]);
    expect(calls.map((c) => [c.table, c.column, c.ids])).toEqual([
      ['notes', 'id', [N1, N2]],
      ['note_recipients', 'note_id', [N1, N2]],
    ]);
    expect(calls[0]!.columns).toBe('id, sender_id, audience, expires_at, body');
    expect(calls[1]!.columns).toBe('note_id, recipient_id, replied_at, video_path, memo');
    expect(r[N1]).toEqual({
      id: N1,
      senderId: 'u1',
      audience: 'all',
      expiresAt: '2026-12-09T00:00:00+00:00',
      body: '뭐해요?',
      recipients: [
        { recipientId: 'u2', repliedAt: null, videoPath: null, memo: null },
        { recipientId: 'u3', repliedAt: '2026-12-08T03:00:00+00:00', videoPath: 'g/notes/x.mp4', memo: '산책' },
      ],
    });
    expect(r[N2]?.recipients).toEqual([]);
  });

  it('CHAT-R16: 쪽지가 없으면 서버를 부르지 않는다', async () => {
    const { client, calls } = fakeClient({});
    await expect(fetchNoteDetails(client, [])).resolves.toEqual({});
    expect(calls).toHaveLength(0);
  });

  it('CHAT-R16: 어느 표든 읽기 오류는 던진다', async () => {
    const boom = new Error('boom');
    await expect(fetchNoteDetails(fakeClient({}, { notes: boom }).client, [N1])).rejects.toBe(boom);
    await expect(fetchNoteDetails(fakeClient({}, { note_recipients: boom }).client, [N1])).rejects.toBe(boom);
  });
});

describe('replyVideoPaths', () => {
  it('NOTE-R10: 답장 영상 경로만 겹치지 않게 모은다(보관이 지나 null인 것은 뺀다)', () => {
    const d = (id: string, paths: (string | null)[]) => ({
      id,
      senderId: 'u1',
      audience: 'all' as const,
      expiresAt: 'x',
      body: 'b',
      recipients: paths.map((p, i) => ({ recipientId: `r${i}`, repliedAt: p ? 't' : null, videoPath: p, memo: null })),
    });
    expect(replyVideoPaths({ a: d('a', ['p2', null]), b: d('b', ['p1', 'p2']) })).toEqual(['p1', 'p2']);
  });
});
