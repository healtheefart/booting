import { useState } from 'react';

import type { NoteSendResult } from './send';

// 빈 1대1 방(아직 방이 없음)에서 쪽지 보내기(GRP-R21, NOTE-R1, R9). 창을 열기만 해서는 방을 만들지 않고,
// 실제로 보낼 때만 ensure로 방을 만든 뒤 그 방에 보낸다(받는 사람 null = 상대).
// 모두 보냈으면 그 방으로 옮긴다. 빠졌으면(pending·daily_limit) 옮기지 않고 결과를 돌려 작성 창이 이유를 보이게 하고,
// 창을 닫을 때(close) 이미 생긴 그 방으로 옮긴다. 방을 만들지 못했으면 닫아도 옮기지 않는다.
export type FirstNoteDeps = {
  ensure(): Promise<string>;
  send(roomId: string, body: string, recipientIds: null): Promise<NoteSendResult>;
  open(roomId: string): void;
};

/** 만든 방 id와 옮겼는지(화면에서는 처음 한 번 만든 상자를 계속 쓴다). 다시 보내도 방을 두 번 만들지 않고, 한 번만 옮긴다 */
type RoomBox = { current: { roomId: string | null; opened: boolean } };

export function createFirstNoteSender(
  deps: FirstNoteDeps,
  created: RoomBox = { current: { roomId: null, opened: false } },
): {
  send(body: string, recipientIds: string[] | null): Promise<NoteSendResult>;
  close(): void;
} {
  const open = () => {
    const box = created.current;
    if (box.roomId === null || box.opened) return;
    box.opened = true;
    deps.open(box.roomId);
  };
  return {
    async send(body) {
      const roomId = created.current.roomId ?? (await deps.ensure());
      created.current.roomId = roomId;
      const r = await deps.send(roomId, body, null);
      if (r.skipped.length === 0) open();
      return r;
    },
    close: open,
  };
}

/**
 * 빈 1대1 방 화면의 [쪽지] 연결. start는 작성 창을 열기만 한다(ensure 없음).
 * onSend·onClose·errorText는 NoteComposer에 그대로 넘긴다. errorText는 1대1 방 거절 문구(directErrorMessage)다.
 */
export function useFirstNote(deps: FirstNoteDeps & { errorText: (e: unknown) => string }): {
  composing: boolean;
  start(): void;
  onSend(body: string, recipientIds: string[] | null): Promise<NoteSendResult>;
  onClose(): void;
  errorText: (e: unknown) => string;
} {
  const [composing, setComposing] = useState(false);
  // 다시 그려도 같은 상자(보낸 뒤 바뀌는 값은 그리기에 쓰지 않는다)
  const [created] = useState<RoomBox>(() => ({ current: { roomId: null, opened: false } }));
  const sender = createFirstNoteSender(deps, created);
  return {
    composing,
    start: () => setComposing(true),
    onSend: sender.send,
    onClose: () => {
      setComposing(false);
      sender.close();
    },
    errorText: deps.errorText,
  };
}
