import type { ChatMessage } from './message-cache';
import { flattenPages, mapPages, nextPageParam, prependMessages, type MessagePages } from './message-pages';
import { CHAT_LIMITS } from './strings';

const G = 'g1';
const msg = (id: string, created_at: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  group_id: G,
  sender_id: 'u1',
  type: 'text',
  body: id,
  ref_type: null,
  ref_id: null,
  created_at,
  ...extra,
});

const pages = (...p: ChatMessage[][]): MessagePages => ({ pages: p, pageParams: p.map(() => null) });

describe('message-pages', () => {
  it('CHAT-R4: 페이지가 다 차면 가장 오래된 서버 행이 다음 커서, 덜 차면 끝', () => {
    const full = Array.from({ length: CHAT_LIMITS.pageSize }, (_, i) =>
      msg(`m${String(i).padStart(2, '0')}`, `2026-11-26T00:00:${String(59 - i).padStart(2, '0')}Z`),
    );
    expect(nextPageParam(full)).toEqual({ created_at: '2026-11-26T00:00:30Z', id: 'm29' });
    expect(nextPageParam(full.slice(1))).toBeUndefined();
    // 서버 행이 하나도 없으면 끝
    expect(nextPageParam(full.map((m) => ({ ...m, status: 'pending' as const })))).toBeUndefined();
  });

  it('CHAT-R3: 새 메시지는 첫 페이지에 합치고, 펼치면 id로 한 번만 최신순', () => {
    const data = pages([msg('b', '2026-11-26T00:00:02Z')], [msg('a', '2026-11-26T00:00:01Z')]);
    const next = prependMessages(data, [msg('c', '2026-11-26T00:00:03Z'), msg('a', '2026-11-26T00:00:01Z')]);
    expect(next?.pages[0]?.map((m) => m.id)).toEqual(['c', 'b', 'a']);
    expect(flattenPages(next).map((m) => m.id)).toEqual(['c', 'b', 'a']);
    expect(prependMessages(undefined, [msg('c', 'x')])).toBeUndefined();
    expect(flattenPages(undefined)).toEqual([]);
    // 빈 캐시(첫 페이지 없음)에도 넣을 수 있다
    expect(prependMessages(pages(), [msg('c', '2026-11-26T00:00:03Z')])?.pages[0]?.map((m) => m.id)).toEqual(['c']);
  });

  it('CHAT-R2: mapPages는 모든 페이지에 같은 변경을 적용', () => {
    const data = pages([msg('b', '2026-11-26T00:00:02Z', { status: 'failed' })], [msg('a', '2026-11-26T00:00:01Z')]);
    const next = mapPages(data, (list) => list.filter((m) => m.id !== 'b'));
    expect(next?.pages).toEqual([[], [msg('a', '2026-11-26T00:00:01Z')]]);
    expect(mapPages(undefined, (l) => l)).toBeUndefined();
  });
});
