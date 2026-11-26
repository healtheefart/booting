import { z } from 'zod';

// 부팅 푸시 data 해석(CHAT-R8, R14, SOC-R3, REC-R17). data 모양은 DB가 push_outbox에 넣을 때 정한다
// (messages_after_insert_push, send_nudge, notify_media_expiring). 외부 입력이라 zod로 검사한다(conventions).
// 챙겨주기 data(care_reminder·care_status)는 src/features/care가 따로 읽는다.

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
  z.object({ kind: z.literal('nudge'), challengeId: uuid, groupId: uuid }),
  z.object({ kind: z.literal('media_expiring'), dayKey }),
]);

export type PushData = z.infer<typeof pushDataSchema>;

export function parsePushData(raw: unknown): PushData | null {
  const r = pushDataSchema.safeParse(raw);
  return r.success ? r.data : null;
}
