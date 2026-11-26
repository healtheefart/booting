/**
 * send-push가 Expo Push로 보낼 메시지를 만들고 응답을 해석하는 순수 로직.
 * Deno·Node 공용이라 외부 import와 런타임 전용 API를 쓰지 않는다.
 * 로그에 토큰·본문을 남기지 않도록, 이 모듈은 아무것도 출력하지 않는다.
 */

/** `claim_push_batch()` 한 행 */
export type ClaimRow = {
  user_id: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  /** 같은 그룹 푸시의 묶음 표시. 채팅·활동 소식만 있다 */
  thread_id: string | null;
  /** 챙겨주기 알림의 확인 버튼 카테고리. 챙겨주기 행만 있다(CARE-R4). 나머지는 null */
  category_id: string | null;
  outbox_ids: number[];
};

/** Expo Push API 메시지 한 건 */
export type ExpoMessage = {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  sound: 'default';
  channelId: 'default';
  /** iOS `aps.thread-id`. 같은 값의 알림은 알림 센터에서 한 묶음으로 보인다(CHAT-R11, ADR-0018) */
  threadId?: string;
  /** 알림 카테고리(iOS·Android). 챙겨주기 알림에 확인 버튼(CARE-R4), 찌르기 알림에 기록하기·확인하기 버튼(SOC-R3)을 붙인다 */
  categoryId?: string;
};

/**
 * 찌르기 알림의 버튼 카테고리(기록하기·확인하기, SOC-R3, ADR-0024).
 * `push_outbox.category_id`는 M3에서 생기므로, 찌르기 행은 data.kind로 알아보고 여기서 붙인다.
 * 앱 `src/lib/push`의 `NUDGE_CATEGORY.id`와 같은 값이어야 한다.
 */
export const NUDGE_CATEGORY_ID = 'nudge';

/** Expo Push 요청 한 번에 담을 수 있는 최대 메시지 수 */
export const EXPO_BATCH_SIZE = 100;

/**
 * 사용자의 모든 기기 토큰으로 한 건씩 메시지를 만든다(AUTH-R7).
 * 토큰이 없는 사용자의 행은 메시지가 없다. `owners[i]`는 i번째 메시지가 처리하는 outbox id다.
 */
export function buildMessages(
  rows: ClaimRow[],
  tokens: { token: string; user_id: string }[],
): { messages: ExpoMessage[]; owners: number[][] } {
  const byUser = new Map<string, string[]>();
  for (const t of tokens) {
    const list = byUser.get(t.user_id);
    if (list) list.push(t.token);
    else byUser.set(t.user_id, [t.token]);
  }

  const messages: ExpoMessage[] = [];
  const owners: number[][] = [];
  for (const r of rows) {
    for (const to of byUser.get(r.user_id) ?? []) {
      const m: ExpoMessage = { to, title: r.title, body: r.body, data: r.data, sound: 'default', channelId: 'default' };
      if (r.thread_id) m.threadId = r.thread_id;
      const categoryId = r.category_id ?? (r.data.kind === 'nudge' ? NUDGE_CATEGORY_ID : null);
      if (categoryId) m.categoryId = categoryId;
      messages.push(m);
      owners.push(r.outbox_ids);
    }
  }
  return { messages, owners };
}

/** 배열을 size개씩 나눈다(Expo 요청 1회 최대 100건). */
export function chunk<T>(xs: T[], size = EXPO_BATCH_SIZE): T[][] {
  if (size < 1) throw new RangeError('size must be >= 1');
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/**
 * Expo 티켓 중 `DeviceNotRegistered` 오류인 것의 토큰. 이 토큰들은 `push_tokens`에서 지운다.
 * `tickets[i]`는 `messages[i]`의 결과다(Expo 응답 순서). 다른 오류는 토큰 문제가 아니라서 지우지 않는다.
 */
export function deadTokens(messages: ExpoMessage[], tickets: unknown[]): string[] {
  const dead: string[] = [];
  messages.forEach((m, i) => {
    const t = tickets[i];
    if (!isRecord(t) || t.status !== 'error') return;
    const details = t.details;
    if (isRecord(details) && details.error === 'DeviceNotRegistered') dead.push(m.to);
  });
  return dead;
}

/**
 * 묶음 요청이 일시 오류(네트워크 실패 = status 0, 5xx, 429)면 그 묶음의 outbox id를 중복 없이 돌려준다.
 * 이 id들은 `unclaim_push`로 되돌려 다음 호출에서 다시 보낸다. 그 밖의 실패(4xx)는 다시 보내도 같으므로 버린다.
 */
export function retryableIds(owners: number[][], result: { ok: boolean; status: number }): number[] {
  if (result.ok) return [];
  const retryable = result.status === 0 || result.status === 429 || result.status >= 500;
  if (!retryable) return [];
  return [...new Set(owners.flat())];
}
