import { resyncSince } from './cursor';
import { compareMessages, hasServerTime, mergeMessages, type ChatMessage } from './message-cache';
import { flattenPages, prependMessages, type MessagePages } from './message-pages';
import { CHAT_LIMITS } from './strings';

// 다시 연결(Realtime SUBSCRIBED)·앱이 앞으로 올 때 끊긴 동안의 메시지를 다시 받는다(CHAT-R3).
// 캐시의 가장 최근 서버 행 시각 이후를 받아 첫 페이지에 합친다. 너무 많이 빠졌으면(resyncMax 이상) 처음부터 다시 읽는다.
// 처음부터 다시 읽을 때도 보내는 중·실패 메시지(서버에 아직 없음)는 버리지 않고 최근 페이지에 다시 합친다.

export type ResyncDeps = {
  get(): MessagePages | undefined;
  update(fn: (d: MessagePages | undefined) => MessagePages | undefined): void;
  fetchSince(since: string): Promise<ChatMessage[]>;
  fetchLatest(): Promise<ChatMessage[]>;
  /** 새로 받은 메시지가 있었다(읽음 갱신용) */
  onReceived(): void;
};

/** 처리했으면 true. 아직 첫 조회 전이면 아무것도 하지 않고 false(첫 조회가 다 받는다). */
export async function resyncMessages(deps: ResyncDeps): Promise<boolean> {
  const data = deps.get();
  if (!data) return false;
  const since = resyncSince(flattenPages(data));
  const rows = since ? await deps.fetchSince(since) : await deps.fetchLatest();
  if (since && rows.length >= CHAT_LIMITS.resyncMax) {
    const latest = await deps.fetchLatest();
    deps.update((d) => replaceWithLatest(d, latest));
  } else if (rows.length > 0) {
    deps.update((d) => prependMessages(d, rows));
  }
  if (rows.length > 0) deps.onReceived();
  return true;
}

/**
 * 캐시를 최근 페이지 하나로 바꾼다(이전 페이지는 위로 올리면 다시 읽는다).
 * 바꾸는 그때의 캐시에서 서버 시각이 없는 메시지(보내는 중·실패·이미 저장됨)와 최근 페이지보다 새 서버 행은 남긴다.
 */
function replaceWithLatest(data: MessagePages | undefined, latest: ChatMessage[]): MessagePages {
  const newest = mergeMessages([], latest)[0];
  // 다 읽은 뒤에 Realtime으로 온 더 새 서버 행도 남긴다
  const local = flattenPages(data).filter((m) => !hasServerTime(m) || (newest && compareMessages(m, newest) < 0));
  return { pages: [mergeMessages(latest, local)], pageParams: [null] };
}
