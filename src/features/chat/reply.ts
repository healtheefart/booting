import type { Href } from 'expo-router';

import { authorLabel } from '@/src/features/social';

import type { ChatMessage } from './message-cache';
import { formatMessageTime } from './message-time';
import type { ReplyRef, ReplyTarget } from './reply-target';
import { chatStrings as s } from './strings';

export {
  refOfTarget,
  replyColumns,
  replyRefOf,
  type ReplyColumns,
  type ReplyRef,
  type ReplyTarget,
} from './reply-target';

// 답장(CHAT-R19) 판단. 원래 내용은 복사하지 않는다: 답장 행에는 대상 종류와 id만 있고,
// 붙은 것은 볼 때 그 사용자 권한(RLS)으로 읽은 행으로 그린다.
// 메시지는 chat_messages view(또는 is_blocked_sender가 붙은 캐시 행)에서만 읽고, 차단한 사람의 것이면 이름·내용 없이 "볼 수 없는 …"이다.
// 기록은 챌린지 기본 제목만 쓴다(개인 제목 없음).

/** 붙은 기록을 그리는 데 쓰는 것(records RLS 조회 + challenges.title) */
export type RecordQuote = {
  id: string;
  user_id: string;
  challenge_id: string;
  day_key: string;
  captured_at: string;
  /** 챌린지 기본 제목 */
  title: string;
  /** 썸네일 서명 URL. 영상이 없거나(보관 기간 지남) 못 받았으면 null */
  thumbUrl: string | null;
};

/** 조회가 실패했다(아직 모름·없음과 구별한다) */
export const LOOKUP_FAILED = 'failed' as const;

/** undefined = 아직 모름(불러오는 중), null = 조회했는데 없음(볼 수 없음) */
export type QuoteLookup = {
  message(id: string): ChatMessage | null | undefined | typeof LOOKUP_FAILED;
  record(id: string): RecordQuote | null | undefined | typeof LOOKUP_FAILED;
  nameOf(userId: string | null): string;
};

export type QuoteView =
  | { state: 'ok'; kind: 'message'; name: string | null; line: string; messageId: string }
  | {
      state: 'ok';
      kind: 'record';
      name: string;
      title: string;
      time: string;
      thumbUrl: string | null;
      route: string;
    }
  | { state: 'deleted' | 'hidden' | 'loading' | 'failed'; text: string };

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 촬영 시각(KST): '12월 3일 오후 3:20' */
function quoteTime(iso: string): string {
  const k = new Date(Date.parse(iso) + KST_OFFSET_MS);
  return s.quoteTime(k.getUTCMonth() + 1, k.getUTCDate(), formatMessageTime(iso));
}

/** 미리보기 한 줄 최대 글자 수. 큰 글씨에서도 자르지 않고 줄바꿈되게 글자로 줄인다 */
const QUOTE_LINE_MAX = 40;

const firstLine = (body: string | null): string => {
  const line = (body ?? '').trim().split('\n')[0]?.trim() ?? '';
  const chars = [...line];
  return chars.length > QUOTE_LINE_MAX ? `${chars.slice(0, QUOTE_LINE_MAX).join('')}…` : line;
};

export const recordRoute = (r: Pick<RecordQuote, 'id' | 'user_id' | 'challenge_id' | 'day_key'>): string =>
  `/challenge/${r.challenge_id}/reel/${r.user_id}/${r.day_key}?start=${r.id}`;

export function quoteView(ref: ReplyRef, lookup: QuoteLookup): QuoteView {
  const isMessage = ref.kind === 'message';
  if (ref.id === null) return { state: 'deleted', text: isMessage ? s.quoteDeletedMessage : s.quoteDeletedRecord };
  const hidden: QuoteView = { state: 'hidden', text: isMessage ? s.quoteHiddenMessage : s.quoteHiddenRecord };
  const found = isMessage ? lookup.message(ref.id) : lookup.record(ref.id);
  if (found === undefined) return { state: 'loading', text: s.quoteLoading };
  if (found === LOOKUP_FAILED) return { state: 'failed', text: s.quoteLoadFailed };
  if (found === null) return hidden;
  if (isMessage) {
    const m = found as ChatMessage;
    // 차단한 사람의 메시지는 이름·내용을 돌려주지 않는다(SOC-R12)
    if (m.is_blocked_sender) return hidden;
    const name =
      m.type === 'system'
        ? null
        : m.author_deleted
          ? authorLabel({ nickname: null, author_deleted: true, left_at: null })
          : lookup.nameOf(m.sender_id);
    return {
      state: 'ok',
      kind: 'message',
      name,
      line: m.type === 'image' ? s.photo : firstLine(m.body),
      messageId: m.id,
    };
  }
  const r = found as RecordQuote;
  return {
    state: 'ok',
    kind: 'record',
    name: lookup.nameOf(r.user_id),
    title: r.title,
    time: quoteTime(r.captured_at),
    thumbUrl: r.thumbUrl,
    route: recordRoute(r),
  };
}

/** 하루 영상·멤버별 하루 목록의 [답장]: 그 기록이 속한 그룹 채팅을 열고 기록을 붙인다 */
export function openReplyToRecord(router: { push: (href: Href) => void }, groupId: string, recordId: string): void {
  router.push(`/group/${groupId}?replyRecord=${recordId}` as Href);
}

/** 그룹 화면 replyRecord 쿼리 → 붙일 기록 */
export function replyTargetFromParam(param: string | string[] | undefined): ReplyTarget | null {
  const id = Array.isArray(param) ? param[0] : param;
  return id ? { kind: 'record', id } : null;
}

/**
 * 붙은 메시지 위치 찾기. 불러온 목록에 없으면 더 없을 때까지(또는 maxLoads번) 이전 대화를 불러오며 다시 찾는다.
 * 못 찾으면 -1.
 */
export async function findOrLoad(o: {
  find: () => number;
  hasMore: () => boolean;
  loadMore: () => Promise<unknown>;
  maxLoads?: number;
}): Promise<number> {
  const max = o.maxLoads ?? 50;
  let index = o.find();
  for (let n = 0; index < 0 && n < max && o.hasMore(); n++) {
    await o.loadMore();
    index = o.find();
  }
  return index;
}
