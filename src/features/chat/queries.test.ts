import type { SupabaseClient } from '@supabase/supabase-js';

import type { ChatMessage } from './message-cache';
import {
  fetchChatImageUrl,
  fetchChallengeGroupId,
  fetchChatMuted,
  fetchMessagesPage,
  fetchMessagesSince,
  fetchReplyMessages,
  fetchReplyRecords,
  fetchUnreadCounts,
  markRead,
  parseMessageRow,
  resolveSystemRoute,
  sendImageMessage,
  sendMessage,
  setChatMuted,
  uploadChatImage,
} from './queries';

type Result = { data: unknown; error: { message: string; code?: string } | null };

// 체인 가짜: 어떤 메서드를 불러도 자기 자신을 돌려주고, await·single·maybeSingle은 결과를 준다.
function chain(result: Result, calls: string[]) {
  const proxy: Record<string, unknown> = {};
  const handler =
    (name: string) =>
    (...a: unknown[]) => {
      calls.push(`${name}(${a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(',')})`);
      return proxy;
    };
  for (const n of ['select', 'eq', 'or', 'gte', 'order', 'limit', 'insert', 'in']) proxy[n] = handler(n);
  proxy.single = async () => result;
  proxy.maybeSingle = async () => result;
  proxy.then = (res: (v: Result) => unknown) => Promise.resolve(result).then(res);
  return proxy;
}

function fakeClient(tables: Record<string, Result>, rpc: Record<string, Result> = {}) {
  const calls: string[] = [];
  const client = {
    from: (t: string) => {
      calls.push(`from(${t})`);
      return chain(tables[t] as Result, calls);
    },
    rpc: async (n: string, a: unknown) => {
      calls.push(`rpc(${n},${JSON.stringify(a)})`);
      return rpc[n] as Result;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

const message: ChatMessage = {
  id: 'm1',
  group_id: 'g1',
  sender_id: 'u1',
  type: 'text',
  body: '안녕',
  ref_type: null,
  ref_id: null,
  created_at: '2026-11-26T00:00:00.123456+00:00',
};
// 서버 행에는 화면이 쓰지 않는 컬럼이 더 있을 수 있다
const row = { ...message, system_kind: null };
const boom = { message: 'boom' };

describe('chat queries', () => {
  // 조회는 차단 표시(is_blocked_sender)가 붙은 view chat_messages에서 한다(SOC-R12, M5 Task 5).
  it('CHAT-R4: 첫 페이지는 최신순 30개, 커서가 있으면 (created_at, id)보다 오래된 것', async () => {
    const { client, calls } = fakeClient({ chat_messages: { data: [row], error: null } });
    await expect(fetchMessagesPage(client, 'g1', null)).resolves.toEqual([message]);
    expect(calls).toEqual([
      'from(chat_messages)',
      'select(id, group_id, sender_id, type, body, ref_type, ref_id, created_at, reply_kind, reply_to_message_id, reply_to_record_id, note_id, is_blocked_sender, author_deleted)',
      'eq(group_id,g1)',
      'order(created_at,{"ascending":false})',
      'order(id,{"ascending":false})',
      'limit(30)',
    ]);
    const second = fakeClient({ chat_messages: { data: [], error: null } });
    await fetchMessagesPage(second.client, 'g1', { created_at: '2026-11-26T00:00:00+00:00', id: 'm9' });
    expect(second.calls).toContain(
      'or(created_at.lt."2026-11-26T00:00:00+00:00",and(created_at.eq."2026-11-26T00:00:00+00:00",id.lt."m9"))',
    );
    const bad = fakeClient({ chat_messages: { data: null, error: boom } });
    await expect(fetchMessagesPage(bad.client, 'g1', null)).rejects.toBe(boom);
  });

  it('CHAT-R3: 재동기화는 since 이후(같은 시각 포함) 최대 100개', async () => {
    const { client, calls } = fakeClient({ chat_messages: { data: [row], error: null } });
    await expect(fetchMessagesSince(client, 'g1', 'T')).resolves.toEqual([message]);
    expect(calls).toContain('gte(created_at,T)');
    expect(calls).toContain('limit(100)');
    const bad = fakeClient({ chat_messages: { data: null, error: boom } });
    await expect(fetchMessagesSince(bad.client, 'g1', 'T')).rejects.toBe(boom);
  });

  it('SOC-R12: 조회 행의 is_blocked_sender를 그대로 담는다', async () => {
    const { client } = fakeClient({
      chat_messages: { data: [{ ...row, is_blocked_sender: true }], error: null },
    });
    await expect(fetchMessagesPage(client, 'g1', null)).resolves.toEqual([{ ...message, is_blocked_sender: true }]);
    const since = fakeClient({ chat_messages: { data: [{ ...row, is_blocked_sender: false }], error: null } });
    await expect(fetchMessagesSince(since.client, 'g1', 'T')).resolves.toEqual([
      { ...message, is_blocked_sender: false },
    ]);
  });

  it('SOC-R13: 조회 행과 Realtime 행의 author_deleted를 그대로 담는다', async () => {
    const { client } = fakeClient({
      chat_messages: { data: [{ ...row, sender_id: null, author_deleted: true }], error: null },
    });
    await expect(fetchMessagesPage(client, 'g1', null)).resolves.toEqual([
      { ...message, sender_id: null, author_deleted: true },
    ]);
    expect(parseMessageRow({ ...row, author_deleted: false })).toEqual({ ...message, author_deleted: false });
  });

  it('CHAT-R1: 보내기는 created_at 없이 text로 넣고 저장된 행을 돌려준다', async () => {
    const { client, calls } = fakeClient({ messages: { data: row, error: null } });
    await expect(sendMessage(client, { id: 'm1', groupId: 'g1', senderId: 'u1', body: '안녕' })).resolves.toEqual(
      message,
    );
    expect(calls).toContain('insert({"id":"m1","group_id":"g1","sender_id":"u1","type":"text","body":"안녕"})');
  });

  it('CHAT-R19: 답장은 reply_kind와 대상 id를 insert에 넣고, 받은 행의 답장 칸을 읽는다', async () => {
    const replyRow = { ...row, reply_kind: 'message', reply_to_message_id: 'm0', reply_to_record_id: null };
    const { client, calls } = fakeClient({ messages: { data: replyRow, error: null } });
    await expect(
      sendMessage(client, {
        id: 'm1',
        groupId: 'g1',
        senderId: 'u1',
        body: '안녕',
        reply: { kind: 'message', id: 'm0' },
      }),
    ).resolves.toEqual({ ...message, reply_kind: 'message', reply_to_message_id: 'm0', reply_to_record_id: null });
    expect(calls).toContain(
      'insert({"id":"m1","group_id":"g1","sender_id":"u1","type":"text","body":"안녕","reply_kind":"message","reply_to_message_id":"m0","reply_to_record_id":null})',
    );
    expect(calls.some((c) => c.startsWith('select(') && c.includes('reply_to_record_id'))).toBe(true);
    // Realtime 행도 답장 칸을 받는다
    expect(
      parseMessageRow({ ...row, reply_kind: 'record', reply_to_message_id: null, reply_to_record_id: null }),
    ).toEqual({
      ...message,
      reply_kind: 'record',
      reply_to_message_id: null,
      reply_to_record_id: null,
    });
  });

  it('CHAT-R19: 붙은 메시지는 chat_messages view에서만, 기록은 records RLS 조회와 기본 제목으로 읽는다', async () => {
    const view = fakeClient({ chat_messages: { data: [{ ...row, is_blocked_sender: true }], error: null } });
    await expect(fetchReplyMessages(view.client, 'g1', ['m1'])).resolves.toEqual([
      { ...message, is_blocked_sender: true },
    ]);
    expect(view.calls).toContain('from(chat_messages)');
    expect(view.calls).not.toContain('from(messages)');
    expect(view.calls).toContain('in(id,["m1"])');
    expect(view.calls).toContain('eq(group_id,g1)');

    const signed: string[][] = [];
    const recCalls: string[] = [];
    const recClient = {
      from: (t: string) => {
        recCalls.push(`from(${t})`);
        return chain(
          {
            data: [
              {
                id: 'r1',
                user_id: 'u3',
                challenge_id: 'c1',
                day_key: '2026-12-03',
                captured_at: '2026-12-03T06:20:00Z',
                video_path: 'c1/u3/r1.mp4',
                thumb_path: 'c1/u3/r1.jpg',
                challenges: { title: '헬스' },
              },
              {
                id: 'r2',
                user_id: 'u3',
                challenge_id: 'c1',
                day_key: '2026-12-03',
                captured_at: '2026-12-03T06:21:00Z',
                video_path: null,
                thumb_path: 'c1/u3/r2.jpg',
                challenges: { title: '헬스' },
              },
            ],
            error: null,
          },
          recCalls,
        );
      },
      storage: {
        from: (bucket: string) => ({
          createSignedUrls: async (paths: string[]) => {
            signed.push([bucket, ...paths]);
            return { data: paths.map((p) => ({ path: p, signedUrl: `https://s/${p}` })), error: null };
          },
        }),
      },
    };
    await expect(fetchReplyRecords(recClient as unknown as SupabaseClient, ['r1', 'r2'])).resolves.toEqual([
      {
        id: 'r1',
        user_id: 'u3',
        challenge_id: 'c1',
        day_key: '2026-12-03',
        captured_at: '2026-12-03T06:20:00Z',
        title: '헬스',
        thumbUrl: 'https://s/c1/u3/r1.jpg',
      },
      {
        id: 'r2',
        user_id: 'u3',
        challenge_id: 'c1',
        day_key: '2026-12-03',
        captured_at: '2026-12-03T06:21:00Z',
        title: '헬스',
        thumbUrl: null,
      },
    ]);
    expect(recCalls).toContain('from(records)');
    // 개인 제목은 읽지 않는다
    expect(recCalls.join(' ')).not.toContain('custom_title');
    // 영상이 남은 기록의 썸네일만 서명한다
    expect(signed).toEqual([['records', 'c1/u3/r1.jpg']]);
    await expect(fetchReplyMessages(view.client, 'g1', [])).resolves.toEqual([]);
    await expect(fetchReplyRecords(recClient as unknown as SupabaseClient, [])).resolves.toEqual([]);
  });

  it('CHAT-R19: 하루 영상의 [답장]은 챌린지의 그룹을 읽는다', async () => {
    const { client, calls } = fakeClient({ challenges: { data: { group_id: 'g1' }, error: null } });
    await expect(fetchChallengeGroupId(client, 'c1')).resolves.toBe('g1');
    expect(calls).toContain('eq(id,c1)');
    const none = fakeClient({ challenges: { data: null, error: null } });
    await expect(fetchChallengeGroupId(none.client, 'c1')).resolves.toBeNull();
  });

  it('CHAT-R2: 같은 id가 이미 있으면(23505) 저장 성공으로 null, 다른 오류는 던진다', async () => {
    const dup = fakeClient({ messages: { data: null, error: { message: 'dup', code: '23505' } } });
    await expect(sendMessage(dup.client, { id: 'm1', groupId: 'g1', senderId: 'u1', body: 'x' })).resolves.toBeNull();
    const bad = fakeClient({ messages: { data: null, error: boom } });
    await expect(sendMessage(bad.client, { id: 'm1', groupId: 'g1', senderId: 'u1', body: 'x' })).rejects.toBe(boom);
  });

  it('CHAT-R3: Realtime 행은 모양이 맞을 때만 받는다', () => {
    expect(parseMessageRow(row)).toEqual(message);
    expect(parseMessageRow({ ...row, type: 'party' })).toBeNull();
    expect(parseMessageRow(null)).toBeNull();
  });

  it('CHAT-R16: 쪽지·쪽지 답장 행도 note_id와 함께 받는다', () => {
    expect(parseMessageRow({ ...row, type: 'note', body: '지금 뭐해요?', note_id: 'n1' })).toEqual({
      ...message,
      type: 'note',
      body: '지금 뭐해요?',
      note_id: 'n1',
    });
    expect(parseMessageRow({ ...row, type: 'note_reply', body: null, note_id: 'n1' })).toEqual({
      ...message,
      type: 'note_reply',
      body: null,
      note_id: 'n1',
    });
    expect(parseMessageRow({ ...row, note_id: null })).toEqual({ ...message, note_id: null });
  });

  it('CHAT-R12: mark_read·unread_counts RPC', async () => {
    const { client, calls } = fakeClient(
      {},
      {
        mark_read: { data: null, error: null },
        unread_counts: {
          data: [
            { group_id: 'g1', unread: 3 },
            { group_id: 'g2', unread: 0 },
          ],
          error: null,
        },
      },
    );
    await markRead(client, 'g1');
    expect(calls).toContain('rpc(mark_read,{"p_group_id":"g1"})');
    await expect(fetchUnreadCounts(client)).resolves.toEqual({ g1: 3, g2: 0 });
    const bad = fakeClient({}, { mark_read: { data: null, error: boom } });
    await expect(markRead(bad.client, 'g1')).rejects.toBe(boom);
  });

  it('CHAT-R10: 채팅 알림 끄기는 set_chat_muted, 상태는 내 멤버 행에서 읽는다', async () => {
    const { client, calls } = fakeClient(
      { group_members: { data: { chat_muted: true }, error: null } },
      { set_chat_muted: { data: null, error: null } },
    );
    await setChatMuted(client, 'g1', true);
    expect(calls).toContain('rpc(set_chat_muted,{"p_group_id":"g1","p_muted":true})');
    await expect(fetchChatMuted(client, 'g1', 'u1')).resolves.toBe(true);
    expect(calls).toContain('eq(user_id,u1)');
    const none = fakeClient({ group_members: { data: null, error: null } });
    await expect(fetchChatMuted(none.client, 'g1', 'u1')).resolves.toBe(false);
    const bad = fakeClient({ group_members: { data: null, error: boom } });
    await expect(fetchChatMuted(bad.client, 'g1', 'u1')).rejects.toBe(boom);
  });

  it('CHAT-R6: 기록 소식은 기록을 찾아 하루 영상, 없으면 null, 챌린지 안내는 상세', async () => {
    const sys = (extra: Partial<ChatMessage>): ChatMessage => ({
      ...message,
      type: 'system',
      sender_id: null,
      ...extra,
    });
    const { client } = fakeClient({
      records: { data: { challenge_id: 'c1', user_id: 'u2', day_key: '2026-11-26' }, error: null },
    });
    await expect(resolveSystemRoute(client, sys({ ref_type: 'record', ref_id: 'r1' }))).resolves.toBe(
      '/challenge/c1/reel/u2/2026-11-26',
    );
    const gone = fakeClient({ records: { data: null, error: null } });
    await expect(resolveSystemRoute(gone.client, sys({ ref_type: 'record', ref_id: 'r1' }))).resolves.toBeNull();
    await expect(resolveSystemRoute(client, sys({ ref_type: 'challenge', ref_id: 'c1' }))).resolves.toBe(
      '/challenge/c1',
    );
    await expect(resolveSystemRoute(client, message)).resolves.toBeNull();
    const bad = fakeClient({ records: { data: null, error: boom } });
    await expect(resolveSystemRoute(bad.client, sys({ ref_type: 'record', ref_id: 'r1' }))).rejects.toBe(boom);
  });
});

describe('chat image queries', () => {
  function storageClient(result: { data?: unknown; error: unknown }) {
    const calls: unknown[][] = [];
    const bucket = {
      upload: async (...a: unknown[]) => {
        calls.push(['upload', ...a]);
        return result;
      },
      createSignedUrls: async (...a: unknown[]) => {
        calls.push(['createSignedUrls', ...a]);
        return result;
      },
    };
    const client = {
      storage: {
        from: (b: string) => {
          calls.push(['from', b]);
          return bucket;
        },
      },
    };
    return { client: client as unknown as SupabaseClient, calls };
  }

  it('CHAT-R5: 사진 메시지는 type image와 image_path로 넣고, 같은 id가 이미 있으면 null', async () => {
    const imageRow = { ...row, type: 'image', body: null };
    const { client, calls } = fakeClient({ messages: { data: imageRow, error: null } });
    await expect(
      sendImageMessage(client, { id: 'm1', groupId: 'g1', senderId: 'u1', imagePath: 'g1/m1.jpg' }),
    ).resolves.toEqual({ ...message, type: 'image', body: null });
    expect(calls).toContain(
      'insert({"id":"m1","group_id":"g1","sender_id":"u1","type":"image","image_path":"g1/m1.jpg"})',
    );
    const dup = fakeClient({ messages: { data: null, error: { message: 'dup', code: '23505' } } });
    await expect(
      sendImageMessage(dup.client, { id: 'm1', groupId: 'g1', senderId: 'u1', imagePath: 'g1/m1.jpg' }),
    ).resolves.toBeNull();
    const bad = fakeClient({ messages: { data: null, error: boom } });
    await expect(
      sendImageMessage(bad.client, { id: 'm1', groupId: 'g1', senderId: 'u1', imagePath: 'g1/m1.jpg' }),
    ).rejects.toBe(boom);
  });

  it('CHAT-R5: 사진은 chat-images에 JPEG로 덮어쓰지 않고 올리고, 이미 있으면(409) 성공으로 본다', async () => {
    const bytes = new ArrayBuffer(4);
    const ok = storageClient({ data: { path: 'g1/m1.jpg' }, error: null });
    await uploadChatImage(ok.client, 'g1/m1.jpg', bytes);
    expect(ok.calls).toEqual([
      ['from', 'chat-images'],
      ['upload', 'g1/m1.jpg', bytes, { contentType: 'image/jpeg', upsert: false }],
    ]);
    const dup = storageClient({ data: null, error: { message: 'The resource already exists', statusCode: '409' } });
    await expect(uploadChatImage(dup.client, 'g1/m1.jpg', bytes)).resolves.toBeUndefined();
    const err = { message: 'Payload too large', statusCode: '413' };
    const bad = storageClient({ data: null, error: err });
    await expect(uploadChatImage(bad.client, 'g1/m1.jpg', bytes)).rejects.toBe(err);
  });

  it('CHAT-R5: 사진은 chat-images의 서명 URL로만 보여 주고, 파일이 없으면 null', async () => {
    const ok = storageClient({ data: [{ path: 'g1/m1.jpg', signedUrl: 'https://signed' }], error: null });
    await expect(fetchChatImageUrl(ok.client, 'g1/m1.jpg')).resolves.toBe('https://signed');
    expect(ok.calls).toEqual([
      ['from', 'chat-images'],
      ['createSignedUrls', ['g1/m1.jpg'], 3600],
    ]);
    const missing = storageClient({ data: [{ path: 'g1/m1.jpg', signedUrl: null }], error: null });
    await expect(fetchChatImageUrl(missing.client, 'g1/m1.jpg')).resolves.toBeNull();
  });
});
