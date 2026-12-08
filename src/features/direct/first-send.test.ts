import { RpcError } from '@/src/features/groups';

import { createFirstSender, sendFirstMessage } from './first-send';
import { directStrings as s } from './strings';

// groups·social index가 끌어오는 네이티브 저장소는 가짜로 바꾼다.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('sendFirstMessage', () => {
  it('GRP-R21: 첫 보내기 때 ensure로 방을 만들고 그 방에 보낸다', async () => {
    const calls: string[] = [];
    const r = await sendFirstMessage('안녕', {
      ensure: async () => {
        calls.push('ensure');
        return 'd1';
      },
      send: async (roomId, body) => {
        calls.push(`send(${roomId},${body})`);
      },
    });
    expect(r).toEqual({ ok: true, roomId: 'd1' });
    expect(calls).toEqual(['ensure', 'send(d1,안녕)']);
  });

  it('SOC-R12: 방을 만들 수 없으면 보내지 않고 중립 문구', async () => {
    const send = jest.fn(async () => undefined);
    const r = await sendFirstMessage('안녕', {
      ensure: async () => {
        throw new RpcError('direct_blocked');
      },
      send,
    });
    expect(r).toEqual({ ok: false, message: s.cannotOpen });
    expect(send).not.toHaveBeenCalled();
  });

  it('보내기가 실패하면 그 문구(닫힌 방 42501은 "상대가 나가서")', async () => {
    const r = await sendFirstMessage('안녕', {
      ensure: async () => 'd1',
      send: async () => {
        throw { code: '42501', message: 'rls' };
      },
    });
    expect(r).toEqual({ ok: false, message: s.closed });
  });
});

describe('sendFirstMessage 23505', () => {
  it('CHAT-R2: 같은 id가 이미 저장됐으면(23505) 보내기 성공으로 본다', async () => {
    const r = await sendFirstMessage('안녕', {
      ensure: async () => 'd1',
      send: async () => {
        throw { code: '23505', message: 'duplicate' };
      },
    });
    expect(r).toEqual({ ok: true, roomId: 'd1' });
  });
});

describe('createFirstSender', () => {
  function setup(sendImpl?: (roomId: string, body: string, id: string) => Promise<void>) {
    let n = 0;
    const sent: { roomId: string; body: string; id: string }[] = [];
    const open = jest.fn();
    const ensure = jest.fn(async () => 'd1');
    const sender = createFirstSender({
      ensure,
      send: async (roomId, body, id) => {
        sent.push({ roomId, body, id });
        if (sendImpl) await sendImpl(roomId, body, id);
      },
      newId: () => `id-${++n}`,
      open,
    });
    return { sender, sent, open, ensure };
  }

  it('GRP-R21: 보내기에 성공하면 그 방으로 한 번만 옮긴다(보내는 중에 방이 보여도 옮기지 않는다)', async () => {
    let release: () => void = () => undefined;
    const { sender, open } = setup(() => new Promise<void>((res) => (release = res)));
    const pending = sender.submit('안녕');
    await Promise.resolve();
    // ensure가 방을 만든 뒤 보내기가 끝나기 전에 방 id가 보여도 이동하지 않는다
    sender.follow('d1');
    expect(sender.isSending()).toBe(true);
    expect(open).not.toHaveBeenCalled();
    release();
    await expect(pending).resolves.toEqual({ ok: true, roomId: 'd1' });
    sender.follow('d1');
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('d1');
  });

  it('GRP-R21: 보내기가 실패하면 오류를 돌려주고 이동하지 않는다', async () => {
    const { sender, open } = setup(async () => {
      throw { code: '42501', message: 'rls' };
    });
    await expect(sender.submit('안녕')).resolves.toEqual({ ok: false, message: s.closed });
    expect(sender.isSending()).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  it('CHAT-R2: 실패 뒤 같은 글을 다시 보내면 같은 id로 보내고, 글이 바뀌면 새 id', async () => {
    let fail = true;
    const { sender, sent } = setup(async () => {
      if (fail) throw new Error('network');
    });
    await sender.submit('안녕');
    await sender.submit('안녕');
    await sender.submit('안녕하세요');
    fail = false;
    await sender.submit('안녕하세요');
    expect(sent.map((x) => x.id)).toEqual(['id-1', 'id-1', 'id-2', 'id-2']);
  });

  it('보내는 중에 또 누르면 보내지 않는다', async () => {
    let release: () => void = () => undefined;
    const { sender, sent } = setup(() => new Promise<void>((res) => (release = res)));
    const first = sender.submit('안녕');
    await expect(sender.submit('안녕')).resolves.toBeNull();
    release();
    await first;
    expect(sent).toHaveLength(1);
  });

  it('GRP-R21: 보내지 않는 동안 상대가 먼저 만든 방이 보이면 그 방으로 한 번 옮긴다', () => {
    const { sender, open } = setup();
    sender.follow(null);
    expect(open).not.toHaveBeenCalled();
    sender.follow('d7');
    sender.follow('d7');
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('d7');
  });
});
