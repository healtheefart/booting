// 채팅 메시지 캐시 병합(CHAT-R1~R4). 낙관적 메시지(pending·failed)와 서버 행(조회·Realtime)을 id로 합친다.

export type ChatMessageStatus = 'pending' | 'sent' | 'failed';

export type ChatMessage = {
  id: string;
  group_id: string;
  sender_id: string | null;
  /** note·note_reply: 쪽지와 쪽지 답장(CHAT-R16). body는 쪽지 글, 답장은 null */
  type: 'text' | 'image' | 'system' | 'note' | 'note_reply';
  body: string | null;
  ref_type: string | null;
  ref_id: string | null;
  created_at: string;
  /** 내가 보낸 사람(활동 소식은 기록 주인)을 차단했는가(SOC-R12). 조회는 chat_messages가 주고, 없으면 false로 본다 */
  is_blocked_sender?: boolean;
  /** 작성자가 계정을 지웠는가(SOC-R13). 이름 대신 "탈퇴한 사용자"를 보여 준다. 없으면 false로 본다 */
  author_deleted?: boolean;
  /** 답장(CHAT-R19). 원래 것이 지워지면 대상 칸만 null이 되고 reply_kind는 남는다 */
  reply_kind?: 'message' | 'record' | null;
  reply_to_message_id?: string | null;
  reply_to_record_id?: string | null;
  /** 쪽지·쪽지 답장이 가리키는 쪽지(CHAT-R16). 다른 종류는 null이거나 없다 */
  note_id?: string | null;
  /** 앱 로컬 상태. 서버에서 온 행은 없거나 'sent' */
  status?: ChatMessageStatus;
  /** 앱 로컬 표시. 이미 저장됨(23505)으로 sent가 됐지만 created_at은 아직 기기 시각이다. 서버 행이 오면 없어진다 */
  clientTime?: true;
  /** 앱 로컬. 보내는 사진의 기기 파일(낙관적 표시, CHAT-R5). 서버 행에는 없다 */
  localUri?: string;
  /** 앱 로컬. 사진을 Storage에 올렸다. 다시 보내기는 INSERT만 한다(CHAT-R5) */
  uploaded?: true;
  /** 앱 로컬. 가장 낮은 품질로도 2MB를 넘는 사진. 올리지 않고 실패로 두며 다시 보내기도 올리지 않는다(#195) */
  tooLarge?: true;
};

/** 서버에 저장된 행인가(조회·Realtime으로 온 것, 또는 보내기 성공으로 표시한 것) */
export const isServerRow = (m: ChatMessage): boolean => m.status === undefined || m.status === 'sent';

/** created_at이 서버 시각인가(커서·다시 받기 기준으로 쓸 수 있나). 기기 시각이 남은 sent 행은 아니다 */
export const hasServerTime = (m: ChatMessage): boolean => isServerRow(m) && m.clientTime !== true;

/**
 * 시각 정렬 키(마이크로초). Postgres는 마이크로초까지 주는데 Date.parse는 밀리초까지만 읽으므로
 * 소수점 넷째~여섯째 자리를 따로 더한다. `+00:00`과 `Z` 표기가 섞여도 같은 순서가 된다.
 */
function timeKey(ts: string): number {
  const frac = /\.(\d+)/.exec(ts)?.[1] ?? '';
  return Date.parse(ts) * 1000 + Number(frac.padEnd(6, '0').slice(3, 6));
}

/** 최신이 앞(created_at desc, id desc). 음수면 a가 앞이다. */
export function compareMessages(a: ChatMessage, b: ChatMessage): number {
  const t = timeKey(b.created_at) - timeKey(a.created_at);
  if (t !== 0) return t;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * id 기준으로 합친다. 같은 id 중 하나가 서버 행이면 서버 행이 이기고 `sent`가 된다
 * (Realtime이 낙관적 메시지보다 먼저 와도 1건). 서버 시각이 있는 행이 기기 시각 sent 행(clientTime)보다 앞선다.
 * 둘 다 로컬이면 새로 온 것이 이긴다(실패 → 다시 보내기).
 */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const m of current) byId.set(m.id, m);
  for (const m of incoming) {
    const prev = byId.get(m.id);
    if (!prev) byId.set(m.id, m);
    else if (hasServerTime(m)) byId.set(m.id, { ...m, status: 'sent' });
    else if (hasServerTime(prev)) byId.set(m.id, { ...prev, status: 'sent' });
    else if (isServerRow(m)) byId.set(m.id, m);
    else if (isServerRow(prev)) byId.set(m.id, prev);
    else byId.set(m.id, m);
  }
  return [...byId.values()].sort(compareMessages);
}

export function setStatus(list: ChatMessage[], id: string, status: ChatMessageStatus): ChatMessage[] {
  return list.map((m) => (m.id === id ? { ...m, status } : m));
}

/** 보내지 못한 메시지를 지운다. 서버에는 없으므로 로컬 목록에서만 뺀다(CHAT-R2). */
export function removeMessage(list: ChatMessage[], id: string): ChatMessage[] {
  return list.filter((m) => m.id !== id);
}
