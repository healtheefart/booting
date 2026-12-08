import type { SupabaseClient } from '@supabase/supabase-js';

import { sendNote } from './send';

const ROOM = '11111111-1111-4111-8111-111111111111';
const U1 = '22222222-2222-4222-8222-222222222222';
const U2 = '33333333-3333-4333-8333-333333333333';

const clientWith = (result: { data: unknown; error: { message: string } | null }) => {
  const rpc = jest.fn(async (_name: string, _args: unknown) => result);
  return { client: { rpc } as unknown as SupabaseClient, rpc };
};

describe('sendNote', () => {
  it('NOTE-R1: send_note를 부르고 skipped의 user_id를 userId로 바꾼다', async () => {
    const { client, rpc } = clientWith({
      data: { sent: [U1], skipped: [{ user_id: U2, reason: 'pending' }] },
      error: null,
    });
    const r = await sendNote(client, ROOM, '지금 뭐해요?', [U1, U2]);
    expect(rpc).toHaveBeenCalledWith('send_note', {
      p_room_id: ROOM,
      p_body: '지금 뭐해요?',
      p_recipient_ids: [U1, U2],
    });
    expect(r).toEqual({ sent: [U1], skipped: [{ userId: U2, reason: 'pending' }] });
  });

  it('NOTE-R1: 전체·1대1 방은 받는 사람을 null로 보낸다', async () => {
    const { client, rpc } = clientWith({ data: { sent: [U1], skipped: [] }, error: null });
    await sendNote(client, ROOM, '안녕', null);
    expect(rpc).toHaveBeenCalledWith('send_note', { p_room_id: ROOM, p_body: '안녕', p_recipient_ids: null });
  });

  it('NOTE-R9: 하루 제한으로 빠진 사람도 이유와 함께 돌려준다', async () => {
    const { client } = clientWith({
      data: { sent: [], skipped: [{ user_id: U1, reason: 'daily_limit' }] },
      error: null,
    });
    await expect(sendNote(client, ROOM, '안녕', [U1])).resolves.toEqual({
      sent: [],
      skipped: [{ userId: U1, reason: 'daily_limit' }],
    });
  });

  it('NOTE-R1: 서버 오류는 코드와 함께 던진다', async () => {
    const { client } = clientWith({ data: null, error: { message: 'direct_closed' } });
    await expect(sendNote(client, ROOM, '안녕', null)).rejects.toMatchObject({ code: 'direct_closed' });
  });

  it('NOTE-R1: 결과 모양이 다르면 던진다', async () => {
    const { client } = clientWith({ data: { sent: 'x' }, error: null });
    await expect(sendNote(client, ROOM, '안녕', null)).rejects.toThrow();
  });
});
