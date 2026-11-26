import type { ChatMessage } from './message-cache';
import { prependMessages, type MessagePages } from './message-pages';
import { resyncMessages, type ResyncDeps } from './resync';
import { CHAT_LIMITS } from './strings';

const msg = (id: string, created_at: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  group_id: 'g1',
  sender_id: 'u2',
  type: 'text',
  body: id,
  ref_type: null,
  ref_id: null,
  created_at,
  ...extra,
});

function setup(initial: MessagePages | undefined, rows: ChatMessage[]) {
  let data = initial;
  const deps: ResyncDeps = {
    get: () => data,
    update: (fn) => {
      data = fn(data);
    },
    fetchSince: jest.fn(async () => rows),
    fetchLatest: jest.fn(async () => rows),
    onReceived: jest.fn(),
  };
  return { deps, data: () => data };
}

describe('resyncMessages', () => {
  it('CHAT-R3: 가장 최근 서버 행 시각 이후를 받아 첫 페이지에 합친다(pending은 기준이 아님)', async () => {
    const a = msg('a', '2026-11-26T00:00:01Z');
    const mine = msg('p', '2026-11-26T09:00:00Z', { status: 'pending' });
    const b = msg('b', '2026-11-26T00:00:02Z');
    const { deps, data } = setup({ pages: [[mine, a]], pageParams: [null] }, [b, a]);
    await expect(resyncMessages(deps)).resolves.toBe(true);
    expect(deps.fetchSince).toHaveBeenCalledWith('2026-11-26T00:00:01Z');
    expect(data()?.pages[0]?.map((m) => m.id)).toEqual(['p', 'b', 'a']);
    expect(deps.onReceived).toHaveBeenCalled();
    expect(deps.fetchLatest).not.toHaveBeenCalled();
  });

  it('CHAT-R3: 서버 행이 없으면 최근 페이지를 받아 합치고, 첫 조회 전이면 아무것도 하지 않는다', async () => {
    const b = msg('b', '2026-11-26T00:00:02Z');
    const empty = setup({ pages: [[]], pageParams: [null] }, [b]);
    await resyncMessages(empty.deps);
    expect(empty.deps.fetchLatest).toHaveBeenCalled();
    expect(empty.data()?.pages[0]).toEqual([b]);

    const none = setup(undefined, [b]);
    await expect(resyncMessages(none.deps)).resolves.toBe(false);
    expect(none.deps.fetchLatest).not.toHaveBeenCalled();

    const quiet = setup({ pages: [[]], pageParams: [null] }, []);
    await resyncMessages(quiet.deps);
    expect(quiet.deps.onReceived).not.toHaveBeenCalled();
  });

  it('CHAT-R3: 빠진 메시지가 너무 많으면(100개 이상) 처음부터 다시 읽는다', async () => {
    const a = msg('a', '2026-11-26T00:00:01Z');
    const many = Array.from({ length: CHAT_LIMITS.resyncMax }, (_, i) => msg(`n${i}`, '2026-11-26T00:00:05Z'));
    const latest = [msg('n9', '2026-11-26T00:00:09Z'), msg('n8', '2026-11-26T00:00:08Z')];
    const older = msg('o', '2026-11-25T00:00:00Z');
    const { deps, data } = setup({ pages: [[a], [older]], pageParams: [null, { created_at: 't', id: 'x' }] }, many);
    (deps.fetchLatest as jest.Mock).mockResolvedValueOnce(latest);
    await resyncMessages(deps);
    expect(deps.fetchLatest).toHaveBeenCalled();
    // 캐시를 버리고 최근 페이지 하나로 바꾼다(이전 페이지는 다시 스크롤하면 읽는다)
    expect(data()).toEqual({ pages: [latest], pageParams: [null] });
    expect(deps.onReceived).toHaveBeenCalled();
  });

  it('CHAT-R3: 처음부터 다시 읽어도 보내는 중·실패 메시지는 남는다', async () => {
    const a = msg('a', '2026-11-26T00:00:01Z');
    const pending = msg('p', '2026-11-26T00:00:20Z', { status: 'pending' });
    const failed = msg('f', '2026-11-26T00:00:21Z', { status: 'failed' });
    const many = Array.from({ length: CHAT_LIMITS.resyncMax }, (_, i) => msg(`n${i}`, '2026-11-26T00:00:05Z'));
    const latest = [msg('n9', '2026-11-26T00:00:09Z')];
    const { deps, data } = setup({ pages: [[failed, pending, a]], pageParams: [null] }, many);
    (deps.fetchLatest as jest.Mock).mockImplementationOnce(async () => {
      // 다시 읽는 동안 하나가 더 실패했고, 다 읽은 뒤의 새 메시지가 Realtime으로 왔다
      deps.update((d) =>
        d ? { ...d, pages: d.pages.map((l) => l.map((m) => (m.id === 'p' ? { ...m, status: 'failed' } : m))) } : d,
      );
      deps.update((d) => prependMessages(d, [msg('r', '2026-11-26T00:00:30Z')]));
      return latest;
    });
    await resyncMessages(deps);
    expect(data()?.pages).toHaveLength(1);
    expect(data()?.pages[0]?.map((m) => [m.id, m.status])).toEqual([
      ['r', undefined],
      ['f', 'failed'],
      ['p', 'failed'],
      ['n9', undefined],
    ]);
  });
});
