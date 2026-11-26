import type { ChatMessage } from './message-cache';
import { flattenPages, type MessagePages } from './message-pages';
import { createChatSender, type ChatSenderDeps } from './sender';

const NOW = new Date('2026-11-26T00:00:00Z');

function setup(send: ChatSenderDeps['send']) {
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
});
