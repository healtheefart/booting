import { summarizeReactions, type ReactionSummary } from './reactions';

// 채팅 메시지의 리액션·댓글 수는 화면에 불러온 메시지 id 묶음으로 한 번에 읽는다(메시지마다 읽지 않는다, N+1 금지).

export type MessageSocial = {
  /** 메시지 id → 6종 요약 */
  reactions: Record<string, ReactionSummary[]>;
  /** 메시지 id → 지우지 않은 댓글 수 */
  commentCounts: Record<string, number>;
};

/** 한 번에 읽는 메시지 수 상한(URL 길이 제한 때문에 나눠 읽는다) */
export const BATCH_SIZE = 100;

export function chunkIds(ids: string[], size: number): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

/** 쿼리 키용: 중복을 없애고 정렬한 id 묶음 */
export const batchIds = (ids: string[]): string[] => [...new Set(ids)].sort();

/** 묶음 조회 결과(행)를 메시지별 요약으로 나눈다. 요청하지 않은 메시지의 행은 무시한다. */
export function splitMessageSocial(
  ids: string[],
  reactionRows: { message_id: string; kind: string; user_id: string }[],
  commentRows: { message_id: string }[],
  me: string,
): MessageSocial {
  const byMessage = new Map<string, { kind: string; user_id: string }[]>(ids.map((id) => [id, []]));
  for (const r of reactionRows) byMessage.get(r.message_id)?.push({ kind: r.kind, user_id: r.user_id });
  const reactions: Record<string, ReactionSummary[]> = {};
  const commentCounts: Record<string, number> = {};
  for (const id of ids) {
    reactions[id] = summarizeReactions(byMessage.get(id) ?? [], me);
    commentCounts[id] = 0;
  }
  for (const c of commentRows) if (c.message_id in commentCounts) commentCounts[c.message_id]! += 1;
  return { reactions, commentCounts };
}

/** 낙관적 토글의 현재 값. 묶음을 아직 못 읽었으면 undefined, 읽었는데 그 메시지가 없으면 0개 요약. */
export function messageSummaryOf(
  data: MessageSocial | undefined,
  id: string,
  me: string,
): ReactionSummary[] | undefined {
  if (data === undefined) return undefined;
  return data.reactions[id] ?? summarizeReactions([], me);
}

/** 한 메시지의 요약만 바꾼 새 값. 묶음을 아직 못 읽었으면 그대로 undefined. */
export function withMessageSummary(
  data: MessageSocial | undefined,
  id: string,
  summary: ReactionSummary[],
): MessageSocial | undefined {
  if (data === undefined) return undefined;
  return { ...data, reactions: { ...data.reactions, [id]: summary } };
}

/** 이미 읽은 값에 새로 읽은 값을 합친다. 같은 메시지는 새 값으로 바꾼다. */
export function mergeMessageSocial(old: MessageSocial | undefined, part: MessageSocial): MessageSocial {
  if (old === undefined) return part;
  return {
    reactions: { ...old.reactions, ...part.reactions },
    commentCounts: { ...old.commentCounts, ...part.commentCounts },
  };
}

/** 아직 읽지 않은 메시지 id */
export function missingIds(data: MessageSocial | undefined, ids: string[]): string[] {
  return ids.filter((id) => data === undefined || !(id in data.reactions));
}

/** 화면에 그릴 6종 요약. 못 읽었어도 개수 0으로 6종을 그린다(눌러서 남길 수 있게). */
export function summaryForDisplay(data: MessageSocial | undefined, id: string, me: string): ReactionSummary[] {
  return messageSummaryOf(data, id, me) ?? summarizeReactions([], me);
}
