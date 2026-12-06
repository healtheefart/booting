import { z } from 'zod';

// 리액션 조회 결과를 좁힌다(외부 입력은 zod로 검증).

const reactionRow = z.object({ kind: z.string(), user_id: z.string() });

export function parseReactionRows(data: unknown): { kind: string; user_id: string }[] {
  return z.array(reactionRow).parse(data ?? []);
}

const messageReactionRow = z.object({ message_id: z.string(), kind: z.string(), user_id: z.string() });

export function parseMessageReactionRows(data: unknown): { message_id: string; kind: string; user_id: string }[] {
  return z.array(messageReactionRow).parse(data ?? []);
}
