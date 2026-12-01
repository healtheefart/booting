/**
 * send-push 한 번 호출의 흐름(인증 → claim → 메시지 → Expo → 토큰 정리·되돌리기)을 순수하게 둔다.
 * 되돌린 행의 시도 횟수 상한(10번)은 DB(`claim_push_batch`·`unclaim_push`·`retry_push_devices`)가 지킨다(ADR-0029).
 * DB·네트워크는 deps로 받으므로 Jest로 검증하고, Deno 셸(`send-push/index.ts`)은 deps를 넘기기만 한다.
 * 로그에는 건수만 남긴다(토큰·본문·사용자 id를 남기지 않음, SECURITY).
 */
import { isAuthorized } from './auth.ts';
import {
  buildMessages,
  deadTokens,
  EXPO_BATCH_SIZE,
  retryableDevices,
  retryableIds,
  type ClaimRow,
  type ExpoMessage,
} from './expo.ts';

/** 한 호출에서 claim을 부르는 최대 횟수 */
export const MAX_ROUNDS = 5;

/** Expo 요청 결과. 네트워크 실패는 `{ ok: false, status: 0, tickets: [] }`로 넘긴다. */
export type PostResult = { ok: boolean; status: number; tickets: unknown[] };

export type SendPushDeps = {
  secret: string;
  claim(): Promise<ClaimRow[]>;
  tokensFor(userIds: string[]): Promise<{ token: string; user_id: string }[]>;
  post(messages: ExpoMessage[]): Promise<PostResult>;
  deleteTokens(tokens: string[]): Promise<void>;
  unclaim(ids: number[]): Promise<void>;
  /** 티켓 일시 오류가 난 기기만 다시 보내게 되돌린다(`retry_push_devices`). `ids[i]`와 `tokens[i]`가 한 짝 */
  retryDevices(ids: number[], tokens: string[]): Promise<void>;
  log(line: string): void;
};

export type SendPushResult = {
  status: number;
  body: { rows: number; sent: number; deadTokens: number; retried: number };
};

type Chunk = { messages: ExpoMessage[]; owners: number[][] };

/**
 * 메시지를 size개씩 나누되 같은 outbox 행(같은 사용자의 여러 기기)이 두 청크로 갈라지지 않게 한다.
 * 한쪽 청크만 실패해 그 행을 되돌리면 이미 받은 기기에 또 가는 일을 막기 위해서다.
 * 한 행의 기기가 size보다 많을 때만 그 행을 size대로 나눈다.
 */
export function chunkByOwner(messages: ExpoMessage[], owners: number[][], size = EXPO_BATCH_SIZE): Chunk[] {
  if (size < 1) throw new RangeError('size must be >= 1');
  // buildMessages는 한 행의 메시지를 연속으로 만든다. 연속한 같은 owners를 한 덩어리로 묶는다.
  const groups: Chunk[] = [];
  const key = (ids: number[]) => ids.join(',');
  messages.forEach((m, i) => {
    const own = owners[i] ?? [];
    const last = groups[groups.length - 1];
    const lastOwn = last?.owners[last.owners.length - 1];
    if (last && lastOwn && key(lastOwn) === key(own)) {
      last.messages.push(m);
      last.owners.push(own);
    } else {
      groups.push({ messages: [m], owners: [own] });
    }
  });

  const out: Chunk[] = [];
  let cur: Chunk = { messages: [], owners: [] };
  const flush = () => {
    if (cur.messages.length > 0) out.push(cur);
    cur = { messages: [], owners: [] };
  };
  for (const g of groups) {
    if (g.messages.length > size) {
      flush();
      for (let i = 0; i < g.messages.length; i += size) {
        out.push({ messages: g.messages.slice(i, i + size), owners: g.owners.slice(i, i + size) });
      }
      continue;
    }
    if (cur.messages.length + g.messages.length > size) flush();
    cur.messages.push(...g.messages);
    cur.owners.push(...g.owners);
  }
  flush();
  return out;
}

export async function runSendPush(authHeader: string | null, deps: SendPushDeps): Promise<SendPushResult> {
  const body = { rows: 0, sent: 0, deadTokens: 0, retried: 0 };
  if (!isAuthorized(authHeader, deps.secret)) return { status: 401, body };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const rows = await deps.claim();
    if (rows.length === 0) break;
    body.rows += rows.length;

    const userIds = [...new Set(rows.map((r) => r.user_id))];
    let tokens: { token: string; user_id: string }[];
    try {
      tokens = await deps.tokensFor(userIds);
    } catch {
      // 잡은 행을 보내지 못한 채 sent_at으로 남기지 않는다. 다음 호출에서 다시 보낸다.
      const ids = [...new Set(rows.flatMap((r) => r.outbox_ids))];
      await deps.unclaim(ids);
      body.retried += ids.length;
      deps.log(`send-push token lookup failed rows=${body.rows} retried=${body.retried}`);
      return { status: 500, body };
    }
    const { messages, owners } = buildMessages(rows, tokens);

    let retriedThisRound = 0;
    for (const c of chunkByOwner(messages, owners)) {
      const result = await deps.post(c.messages);
      const retry = retryableIds(c.owners, result);
      if (retry.length > 0) {
        await deps.unclaim(retry);
        retriedThisRound += retry.length;
        continue;
      }
      if (!result.ok) continue;
      body.sent += c.messages.length;
      const dead = deadTokens(c.messages, result.tickets);
      if (dead.length > 0) {
        await deps.deleteTokens(dead);
        body.deadTokens += dead.length;
      }
      // 티켓 단위 일시 오류(MessageRateExceeded)는 그 기기만 다시 보낸다. 이미 받은 기기에는 또 가지 않는다(#87).
      const again = retryableDevices(c.messages, c.owners, result.tickets);
      if (again.ids.length > 0) {
        await deps.retryDevices(again.ids, again.tokens);
        retriedThisRound += new Set(again.ids).size;
      }
    }
    body.retried += retriedThisRound;
    // 되돌린 행을 같은 호출에서 곧바로 다시 잡으면 Expo 장애 중에 헛돈다. 다음 cron(1분)에 다시 보낸다.
    if (retriedThisRound > 0) break;
  }

  deps.log(`send-push rows=${body.rows} sent=${body.sent} deadTokens=${body.deadTokens} retried=${body.retried}`);
  return { status: 200, body };
}
