import { RpcError } from '@/src/features/groups';

import { sendFirstMessage } from './first-send';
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
