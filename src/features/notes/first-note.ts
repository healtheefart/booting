import type { NoteSendResult } from './send';

// 빈 1대1 방(아직 방이 없음)에서 쪽지 보내기(GRP-R21, NOTE-R1). 창을 열기만 해서는 방을 만들지 않고,
// 실제로 보낼 때만 ensure로 방을 만든 뒤 그 방에 보내고(받는 사람 null = 상대) 그 방으로 옮긴다.
export type FirstNoteDeps = {
  ensure(): Promise<string>;
  send(roomId: string, body: string, recipientIds: null): Promise<NoteSendResult>;
  open(roomId: string): void;
};

export function createFirstNoteSender(deps: FirstNoteDeps): {
  send(body: string, recipientIds: string[] | null): Promise<NoteSendResult>;
} {
  return {
    async send(body) {
      const roomId = await deps.ensure();
      const r = await deps.send(roomId, body, null);
      deps.open(roomId);
      return r;
    },
  };
}
