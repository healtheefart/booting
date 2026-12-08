import { messageBodySchema } from './body-schema';
import { chatImagePath } from './image';
import { removeMessage, setStatus, type ChatMessage } from './message-cache';
import { mapPages, prependMessages, type MessagePages } from './message-pages';
import type { OutgoingImage, OutgoingMessage } from './queries';
import { replyColumns, replyRefOf, type ReplyTarget } from './reply-target';

// 보내기·다시 보내기·삭제(CHAT-R1, R2, R5). 화면에 바로 보이게(pending) 캐시에 먼저 넣고, 결과에 따라 sent·failed로 바꾼다.
// 다시 보내기는 같은 id로 보내므로 서버에 두 번 저장되지 않는다.
// 사진은 기기 파일로 먼저 보여 주고 → Storage에 올리고 → INSERT한다. 올리기가 끝났으면 다시 보내기는 INSERT만 한다.

export type ChatSenderDeps = {
  groupId: string;
  senderId: string;
  /** 캐시 바꾸기(queryClient.setQueryData) */
  update(fn: (d: MessagePages | undefined) => MessagePages | undefined): void;
  /** 지금 캐시 */
  get(): MessagePages | undefined;
  send(m: OutgoingMessage): Promise<ChatMessage | null>;
  /** 줄인 JPEG 기기 파일을 chat-images 버킷의 path에 올린다 */
  upload(path: string, localUri: string): Promise<void>;
  sendImage(m: OutgoingImage): Promise<ChatMessage | null>;
  newId(): string;
  now(): Date;
  /** 보내기 실패 오류(선택). 닫힌 1대1 방(42501)이면 화면이 입력칸 대신 안내를 보인다(GRP-R23) */
  onError?(e: unknown): void;
};

export type ChatSender = {
  /** 본문을 검사해 보낸다. 빈 값·1,000자 초과면 보내지 않고 false. reply가 있으면 답장(CHAT-R19) */
  send(body: string, reply?: ReplyTarget): boolean;
  /**
   * 줄인 JPEG 기기 파일(localUri) 한 장을 보낸다(CHAT-R5).
   * tooLarge면 올리지 않고 바로 실패로 둔다. 다시 보내기도 올리지 않는다(삭제만 의미 있음, #195)
   */
  sendImage(localUri: string, opts?: { tooLarge?: boolean }): void;
  /** 실패한 메시지를 같은 id로 다시 보낸다 */
  retry(id: string): void;
  /** 보내지 못한 메시지를 지운다(서버에는 없다) */
  remove(id: string): void;
};

/** 아직 보내는 중(pending)인 그 메시지만 바꾼다 */
function markPending(list: ChatMessage[], id: string, patch: Partial<ChatMessage>): ChatMessage[] {
  return list.map((x) => (x.id === id && x.status === 'pending' ? { ...x, ...patch } : x));
}

export function createChatSender(deps: ChatSenderDeps): ChatSender {
  const save = async (m: ChatMessage): Promise<ChatMessage | null> => {
    if (m.type !== 'image') {
      // 다시 보내기도 낙관적 행에 넣어 둔 답장 칸을 그대로 싣는다
      const ref = replyRefOf(m);
      const reply = ref?.id ? ({ kind: ref.kind, id: ref.id } as ReplyTarget) : undefined;
      return deps.send({
        id: m.id,
        groupId: deps.groupId,
        senderId: deps.senderId,
        body: m.body ?? '',
        ...(reply ? { reply } : {}),
      });
    }
    const imagePath = chatImagePath(deps.groupId, m.id);
    if (!m.uploaded) {
      await deps.upload(imagePath, m.localUri ?? '');
      deps.update((d) => mapPages(d, (l) => l.map((x) => (x.id === m.id ? { ...x, uploaded: true } : x))));
    }
    return deps.sendImage({ id: m.id, groupId: deps.groupId, senderId: deps.senderId, imagePath });
  };

  const deliver = (m: ChatMessage) => {
    save(m).then(
      // 이미 저장됨(null)이면 서버 행이 없어 created_at이 기기 시각으로 남는다. 커서·다시 받기 기준에서 빼도록 표시한다.
      (row) =>
        deps.update((d) =>
          row
            ? prependMessages(d, [row])
            : mapPages(d, (l) => markPending(l, m.id, { status: 'sent', clientTime: true })),
        ),
      // 응답만 실패하고 Realtime·재동기화로 이미 sent가 됐으면 그대로 둔다(보내는 중인 것만 실패로)
      (e: unknown) => {
        deps.update((d) => mapPages(d, (l) => markPending(l, m.id, { status: 'failed' })));
        deps.onError?.(e);
      },
    );
  };

  return {
    send(body, reply) {
      const parsed = messageBodySchema.safeParse(body);
      if (!parsed.success) return false;
      const local: ChatMessage = {
        id: deps.newId(),
        group_id: deps.groupId,
        sender_id: deps.senderId,
        type: 'text',
        body: parsed.data,
        ref_type: null,
        ref_id: null,
        created_at: deps.now().toISOString(),
        status: 'pending',
        ...replyColumns(reply),
      };
      deps.update((d) => prependMessages(d, [local]));
      deliver(local);
      return true;
    },
    sendImage(localUri, opts) {
      if (opts?.tooLarge) {
        const failed: ChatMessage = {
          id: deps.newId(),
          group_id: deps.groupId,
          sender_id: deps.senderId,
          type: 'image',
          body: null,
          ref_type: null,
          ref_id: null,
          created_at: deps.now().toISOString(),
          status: 'failed',
          localUri,
          tooLarge: true,
        };
        deps.update((d) => prependMessages(d, [failed]));
        return;
      }
      const local: ChatMessage = {
        id: deps.newId(),
        group_id: deps.groupId,
        sender_id: deps.senderId,
        type: 'image',
        body: null,
        ref_type: null,
        ref_id: null,
        created_at: deps.now().toISOString(),
        status: 'pending',
        localUri,
      };
      deps.update((d) => prependMessages(d, [local]));
      deliver(local);
    },
    retry(id) {
      const failed = deps
        .get()
        ?.pages.flat()
        .find((m) => m.id === id && m.status === 'failed');
      // 2MB를 넘는 사진은 같은 파일로 다시 올려도 버킷이 거부하므로 실패로 둔다(#195)
      if (!failed || failed.tooLarge) return;
      deps.update((d) => mapPages(d, (l) => setStatus(l, id, 'pending')));
      deliver(failed);
    },
    remove(id) {
      deps.update((d) => mapPages(d, (l) => removeMessage(l, id)));
    },
  };
}
