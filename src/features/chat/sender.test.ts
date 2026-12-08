import { olderCursor, resyncSince } from './cursor';
import type { ChatMessage } from './message-cache';
import { flattenPages, prependMessages, type MessagePages } from './message-pages';
import { createChatSender, type ChatSenderDeps } from './sender';

const NOW = new Date('2026-11-26T00:00:00Z');

function setup(send: ChatSenderDeps['send'], extra: Partial<ChatSenderDeps> = {}) {
  let data: MessagePages | undefined = { pages: [[]], pageParams: [null] };
  let n = 0;
  const deps: ChatSenderDeps = {
    groupId: 'g1',
    senderId: 'u1',
    update: (fn) => {
      data = fn(data);
    },
    get: () => data,
    send: jest.fn(send),
    newId: () => `id${++n}`,
    now: () => NOW,
    upload: jest.fn(async () => undefined),
    sendImage: jest.fn(async () => null),
    ...extra,
  };
  return { sender: createChatSender(deps), deps, list: () => flattenPages(data) };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

const serverRow = (id: string, body: string): ChatMessage => ({
  id,
  group_id: 'g1',
  sender_id: 'u1',
  type: 'text',
  body,
  ref_type: null,
  ref_id: null,
  created_at: '2026-11-26T00:00:01.000001+00:00',
});

describe('createChatSender', () => {
  it('GRP-R23: 보내기 실패 오류를 onError로 알린다(닫힌 1대1 방 42501 안내용)', async () => {
    const denied = { code: '42501', message: 'rls' };
    const onError = jest.fn();
    const { sender, list } = setup(
      async () => {
        throw denied;
      },
      { onError },
    );
    sender.send('안녕');
    await flush();
    expect(onError).toHaveBeenCalledWith(denied);
    expect(list()[0]?.status).toBe('failed');
    // onError가 없어도 그대로 실패로 둔다
    const plain = setup(async () => {
      throw denied;
    });
    plain.sender.send('안녕');
    await flush();
    expect(plain.list()[0]?.status).toBe('failed');
  });

  it('CHAT-R1: 앞뒤 공백을 뗀 본문을 바로 보여 주고(pending) 저장되면 서버 행으로 바꾼다', async () => {
    const { sender, deps, list } = setup(async (m) => serverRow(m.id, m.body));
    expect(sender.send('  밥 먹었니  ')).toBe(true);
    expect(list()).toEqual([
      expect.objectContaining({ id: 'id1', body: '밥 먹었니', status: 'pending', created_at: NOW.toISOString() }),
    ]);
    expect(deps.send).toHaveBeenCalledWith({ id: 'id1', groupId: 'g1', senderId: 'u1', body: '밥 먹었니' });
    await flush();
    expect(list()).toEqual([{ ...serverRow('id1', '밥 먹었니'), status: 'sent' }]);
  });

  it('CHAT-R1: 빈 값·공백만·1,000자 초과는 보내지 않는다', () => {
    const { sender, deps, list } = setup(async () => null);
    expect(sender.send('')).toBe(false);
    expect(sender.send(' \n\t ')).toBe(false);
    expect(sender.send('가'.repeat(1001))).toBe(false);
    expect(deps.send).not.toHaveBeenCalled();
    expect(list()).toEqual([]);
    expect(sender.send('가'.repeat(1000))).toBe(true);
  });

  it('CHAT-R2: 실패하면 failed, 다시 보내기는 같은 id로 보내고 이미 저장됐으면(null) sent', async () => {
    let fail = true;
    const { sender, deps, list } = setup(async () => {
      if (fail) throw new Error('offline');
      return null;
    });
    sender.send('안녕');
    await flush();
    expect(list()[0]?.status).toBe('failed');
    fail = false;
    sender.retry('id1');
    expect(list()[0]?.status).toBe('pending');
    await flush();
    expect(list()).toHaveLength(1);
    expect(list()[0]).toEqual(expect.objectContaining({ id: 'id1', status: 'sent' }));
    expect((deps.send as jest.Mock).mock.calls.map((c) => (c[0] as { id: string }).id)).toEqual(['id1', 'id1']);
    // 실패 상태가 아니거나 없는 id는 다시 보내지 않는다
    sender.retry('id1');
    sender.retry('nope');
    expect(deps.send).toHaveBeenCalledTimes(2);
  });

  it('CHAT-R2: 보내지 못한 메시지는 지울 수 있다', async () => {
    const { sender, list } = setup(async () => {
      throw new Error('offline');
    });
    sender.send('안녕');
    await flush();
    sender.remove('id1');
    expect(list()).toEqual([]);
  });

  it('CHAT-R2: 응답 실패 전에 Realtime으로 sent가 된 메시지는 failed로 바꾸지 않음', async () => {
    let reject: (e: Error) => void = () => undefined;
    const { sender, deps, list } = setup(
      () =>
        new Promise<ChatMessage | null>((_, rj) => {
          reject = rj;
        }),
    );
    sender.send('안녕');
    // 응답이 오기 전에 Realtime이 저장된 행을 먼저 넣었다
    deps.update((d) => prependMessages(d, [serverRow('id1', '안녕')]));
    expect(list()[0]?.status).toBe('sent');
    reject(new Error('timeout'));
    await flush();
    expect(list()).toEqual([{ ...serverRow('id1', '안녕'), status: 'sent' }]);
  });

  it('CHAT-R3: 이미 저장됨(null)으로 sent가 된 메시지의 기기 시각은 다시 받기·이전 페이지 기준이 아님', async () => {
    const { sender, list } = setup(async () => null);
    sender.send('안녕');
    await flush();
    expect(list()[0]).toEqual(expect.objectContaining({ id: 'id1', status: 'sent', created_at: NOW.toISOString() }));
    expect(resyncSince(list())).toBeNull();
    expect(olderCursor(list())).toBeNull();
  });

  it('CHAT-R5: 사진은 기기 사진으로 바로 보여 주고(pending) 올린 뒤 {group_id}/{id}.jpg로 저장한다', async () => {
    const order: string[] = [];
    const upload = jest.fn(async (path: string) => {
      order.push(`upload:${path}`);
    });
    const sendImage = jest.fn(async (m: { id: string; imagePath: string }) => {
      order.push(`insert:${m.imagePath}`);
      return { ...serverRow(m.id, ''), type: 'image' as const, body: null };
    });
    const { sender, list } = setup(async () => null, { upload, sendImage });
    sender.sendImage('file:///photo.jpg');
    expect(list()).toEqual([
      expect.objectContaining({
        id: 'id1',
        type: 'image',
        body: null,
        localUri: 'file:///photo.jpg',
        status: 'pending',
      }),
    ]);
    await flush();
    expect(upload).toHaveBeenCalledWith('g1/id1.jpg', 'file:///photo.jpg');
    expect(sendImage).toHaveBeenCalledWith({ id: 'id1', groupId: 'g1', senderId: 'u1', imagePath: 'g1/id1.jpg' });
    expect(order).toEqual(['upload:g1/id1.jpg', 'insert:g1/id1.jpg']);
    expect(list()).toEqual([expect.objectContaining({ id: 'id1', type: 'image', status: 'sent' })]);
  });

  it('CHAT-R5: 올리기에 실패하면 failed, 다시 보내기는 다시 올린다', async () => {
    let fail = true;
    const upload = jest.fn(async () => {
      if (fail) throw new Error('offline');
    });
    const sendImage = jest.fn(async () => null);
    const { sender, list } = setup(async () => null, { upload, sendImage });
    sender.sendImage('file:///photo.jpg');
    await flush();
    expect(list()[0]).toEqual(expect.objectContaining({ status: 'failed' }));
    expect(list()[0]?.uploaded).toBeUndefined();
    expect(sendImage).not.toHaveBeenCalled();
    fail = false;
    sender.retry('id1');
    await flush();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(sendImage).toHaveBeenCalledTimes(1);
    expect(list()[0]).toEqual(expect.objectContaining({ id: 'id1', status: 'sent' }));
  });

  it('CHAT-R5: 올리기는 됐는데 저장에 실패하면 다시 보내기는 INSERT만 한다', async () => {
    let fail = true;
    const upload = jest.fn(async () => undefined);
    const sendImage = jest.fn(async () => {
      if (fail) throw new Error('offline');
      return null;
    });
    const { sender, list } = setup(async () => null, { upload, sendImage });
    sender.sendImage('file:///photo.jpg');
    await flush();
    expect(list()[0]).toEqual(expect.objectContaining({ status: 'failed', uploaded: true }));
    fail = false;
    sender.retry('id1');
    await flush();
    expect(upload).toHaveBeenCalledTimes(1);
    expect(sendImage).toHaveBeenCalledTimes(2);
    expect((sendImage.mock.calls as unknown as [{ id: string }][]).map((c) => c[0].id)).toEqual(['id1', 'id1']);
    expect(list()[0]).toEqual(expect.objectContaining({ id: 'id1', status: 'sent' }));
  });

  it('CHAT-R5: 가장 낮은 품질로도 2MB를 넘는 사진은 올리지 않고 실패로 두고, 다시 보내기도 올리지 않음', async () => {
    const upload = jest.fn(async () => undefined);
    const sendImage = jest.fn(async () => null);
    const { sender, list } = setup(async () => null, { upload, sendImage });
    sender.sendImage('file:///huge.jpg', { tooLarge: true });
    expect(list()).toEqual([
      expect.objectContaining({ id: 'id1', type: 'image', localUri: 'file:///huge.jpg', status: 'failed' }),
    ]);
    sender.retry('id1');
    await flush();
    expect(list()[0]).toEqual(expect.objectContaining({ id: 'id1', status: 'failed' }));
    expect(upload).not.toHaveBeenCalled();
    expect(sendImage).not.toHaveBeenCalled();
    // 지우기는 그대로 된다
    sender.remove('id1');
    expect(list()).toEqual([]);
  });

  it('CHAT-R19: 보내면 reply_kind와 대상 id가 실림, 다시 보내기에도 그대로', async () => {
    let fail = true;
    const { sender, deps, list } = setup(async () => {
      if (fail) throw new Error('offline');
      return null;
    });
    expect(sender.send('나도!', { kind: 'message', id: 'm9' })).toBe(true);
    // 보내는 중에도 말풍선 위에 붙은 것이 보이게 낙관적 행에 답장 칸을 넣는다
    expect(list()[0]).toMatchObject({ reply_kind: 'message', reply_to_message_id: 'm9', reply_to_record_id: null });
    expect(deps.send).toHaveBeenLastCalledWith({
      id: 'id1',
      groupId: 'g1',
      senderId: 'u1',
      body: '나도!',
      reply: { kind: 'message', id: 'm9' },
    });
    await flush();
    expect(list()[0]!.status).toBe('failed');
    fail = false;
    sender.retry('id1');
    expect(deps.send).toHaveBeenLastCalledWith({
      id: 'id1',
      groupId: 'g1',
      senderId: 'u1',
      body: '나도!',
      reply: { kind: 'message', id: 'm9' },
    });
    // 기록 답장도 같은 방식
    sender.send('멋져요', { kind: 'record', id: 'r1' });
    expect(deps.send).toHaveBeenLastCalledWith(expect.objectContaining({ reply: { kind: 'record', id: 'r1' } }));
    expect(list().find((m) => m.id === 'id2')).toMatchObject({ reply_kind: 'record', reply_to_record_id: 'r1' });
    // 답장이 아니면 reply를 싣지 않는다
    sender.send('그냥');
    expect((deps.send as jest.Mock).mock.calls.at(-1)![0]).not.toHaveProperty('reply');
  });
});
