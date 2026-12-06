import { directErrorMessage } from './errors';

// 빈 1대1 방 화면의 첫 보내기(GRP-R21): 이때 처음 ensure_direct_room으로 방을 만들고 그 방에 보낸다.
// 열어 보기만 해서는 만들지 않는다.
export type FirstSendDeps = {
  ensure(): Promise<string>;
  send(roomId: string, body: string): Promise<void>;
};

export type FirstSendResult = { ok: true; roomId: string } | { ok: false; message: string };

export async function sendFirstMessage(body: string, deps: FirstSendDeps): Promise<FirstSendResult> {
  try {
    const roomId = await deps.ensure();
    await deps.send(roomId, body);
    return { ok: true, roomId };
  } catch (e) {
    return { ok: false, message: directErrorMessage(e) };
  }
}
