import { isAlreadySaved } from '@/src/features/chat';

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
    try {
      await deps.send(roomId, body);
    } catch (e) {
      // 같은 id가 이미 저장됨(응답만 못 받았던 첫 요청) → 저장 성공(CHAT-R2)
      if (!isAlreadySaved(e)) throw e;
    }
    return { ok: true, roomId };
  } catch (e) {
    return { ok: false, message: directErrorMessage(e) };
  }
}

export type FirstSenderDeps = {
  ensure(): Promise<string>;
  /** 기기에서 만든 메시지 id로 저장한다 */
  send(roomId: string, body: string, messageId: string): Promise<void>;
  newId(): string;
  /** 그 방 채팅 화면으로 옮긴다. 한 화면에서 한 번만 부른다 */
  open(roomId: string): void;
};

export type FirstSender = {
  /** 보낸다. 이미 보내는 중이거나 방으로 옮겼으면 아무것도 하지 않고 null */
  submit(body: string): Promise<FirstSendResult | null>;
  /** 상대가 먼저 방을 만들어 방 id가 보이면 그 방으로 옮긴다. 보내는 중에는 옮기지 않는다(보내기 결과가 정한다) */
  follow(roomId: string | null): void;
  isSending(): boolean;
};

/**
 * 빈 1대1 방의 첫 보내기 흐름(GRP-R21, CHAT-R2).
 * - 보내는 중에는 방으로 옮기지 않고, 성공하면 그 방으로 한 번만 옮긴다. 실패하면 옮기지 않고 결과(문구)를 돌려준다.
 * - 메시지 id는 글 하나에 하나: 실패 뒤 같은 글을 다시 보내면 같은 id(두 번 저장되지 않음), 글이 바뀌거나 성공하면 새 id.
 */
export function createFirstSender(deps: FirstSenderDeps): FirstSender {
  let sending = false;
  let opened = false;
  let draft: { body: string; id: string } | null = null;

  const open = (roomId: string) => {
    if (opened) return;
    opened = true;
    deps.open(roomId);
  };

  return {
    async submit(body) {
      if (sending || opened) return null;
      sending = true;
      if (!draft || draft.body !== body) draft = { body, id: deps.newId() };
      const id = draft.id;
      const r = await sendFirstMessage(body, {
        ensure: deps.ensure,
        send: (roomId, text) => deps.send(roomId, text, id),
      });
      sending = false;
      if (r.ok) {
        draft = null;
        open(r.roomId);
      }
      return r;
    },
    follow(roomId) {
      if (roomId && !sending) open(roomId);
    },
    isSending: () => sending,
  };
}
