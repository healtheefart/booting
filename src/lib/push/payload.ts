import { z } from 'zod';

// 부팅 푸시 data 해석(CHAT-R8, R14, REC-R17). data 모양은 DB가 push_outbox에 넣을 때 정한다
// (messages_after_insert_push, notify_media_expiring). 외부 입력이라 zod로 검사한다(conventions).
// 챌린지 알림(kind 'challenge_alarm', CHL-R22)은 여기 넣지 않는다. 버튼 처리와 이동은 src/features/challenge-alarms가
// 따로 하므로, 여기서 읽으면 usePushResponse가 한 번 더 이동한다.

const uuid = z.string().uuid();
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const pushDataSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('chat'), groupId: uuid }),
  z.object({
    kind: z.literal('activity'),
    groupId: uuid,
    messageId: uuid,
    challengeId: uuid,
    userId: uuid,
    dayKey,
  }),
  z.object({ kind: z.literal('media_expiring'), dayKey }),
]);

export type PushData = z.infer<typeof pushDataSchema>;

export function parsePushData(raw: unknown): PushData | null {
  const r = pushDataSchema.safeParse(raw);
  return r.success ? r.data : null;
}
