import { useEffect } from 'react';
import { AppState } from 'react-native';

import type { ChatMessage } from './message-cache';
import type { MessagePages } from './message-pages';
import {
  fetchChatMuted,
  fetchMessagesPage,
  fetchMessagesSince,
  fetchChatImageUrl,
  fetchReplyMessages,
  fetchReplyRecords,
  fetchUnreadCounts,
  markRead,
  sendImageMessage,
  sendMessage,
  setChatMuted,
  uploadChatImage,
} from './queries';
import { useChatImageUrl } from './use-chat-image';
import { useChatMessages } from './use-chat-messages';
import { chatChannelName, useChatRealtime } from './use-chat-realtime';
import { useSendMessage } from './use-send-message';
import { useChatMuted, useMarkRead, useSetChatMuted, useUnreadCounts } from './use-unread-counts';
import { useChatViewingStore, useViewingChat, viewingChatGroupId } from './viewing-store';
import { useReplyLookup } from './use-reply-lookup';
import { LOOKUP_FAILED } from './reply';
import { openReplyToChallengeRecord } from './open-reply';

// 훅 연결부가 키와 읽기·쓰기 함수에 제대로 이어졌는지 확인한다. 쿼리 라이브러리·서버·React 효과는 가짜로 바꾼다.
type Handler = (payload: { new: unknown }) => void;
const mockChannel = {
  handler: null as Handler | null,
  onArgs: null as unknown,
  status: null as ((s: string) => void) | null,
  on(_e: string, args: unknown, h: Handler) {
    this.onArgs = args;
    this.handler = h;
    return this;
  },
  subscribe(cb: (s: string) => void) {
    this.status = cb;
    return this;
  },
};
const mockClient = {
  channel: jest.fn(() => mockChannel),
  removeChannel: jest.fn(async () => 'ok'),
};
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));
// social index(차단 목록 훅)가 끌어오는 네이티브 저장소는 가짜로 바꾼다.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

let mockCache: Record<string, unknown> = {};
const mockQc = {
  setQueryData: jest.fn((key: unknown, v: unknown) => {
    const k = JSON.stringify(key);
    mockCache[k] = typeof v === 'function' ? (v as (d: unknown) => unknown)(mockCache[k]) : v;
  }),
  getQueryData: jest.fn((key: unknown) => mockCache[JSON.stringify(key)]),
  invalidateQueries: jest.fn(async () => undefined),
  getQueryCache: () => ({
    findAll: ({ queryKey }: { queryKey: unknown[] }) =>
      [...mockReplyCache.keys()]
        .map((k) => JSON.parse(k) as unknown[])
        .filter((key) => queryKey.every((part, i) => key[i] === part))
        .map((key) => ({ queryKey: key })),
  }),
};
const mockUseQuery = jest.fn((o: unknown) => o);
/** 답장 미리보기 쿼리 캐시 가짜: 키(JSON) → 결과. useQueries가 처음 보는 키를 만든다 */
const mockReplyCache = new Map<string, { data: unknown; isError: boolean }>();
type MockQ = { queryKey: unknown[]; queryFn: () => Promise<unknown>; refetchInterval?: unknown };
const mockUseQueries = jest.fn(({ queries }: { queries: MockQ[] }) =>
  queries.map((q) => {
    const k = JSON.stringify(q.queryKey);
    if (!mockReplyCache.has(k)) mockReplyCache.set(k, { data: undefined, isError: false });
    return mockReplyCache.get(k)!;
  }),
);
const mockUseInfiniteQuery = jest.fn((o: unknown) => o);
const mockUseMutation = jest.fn((o: unknown) => o);
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: unknown) => mockUseQuery(o),
  useQueries: (o: { queries: MockQ[] }) => mockUseQueries(o),
  useInfiniteQuery: (o: unknown) => mockUseInfiniteQuery(o),
  useMutation: (o: unknown) => mockUseMutation(o),
  useQueryClient: () => mockQc,
}));
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: jest.fn(),
  useMemo: (f: () => unknown) => f(),
  useRef: (v: unknown) => ({ current: v }),
}));
const row = (id: string, created_at: string): ChatMessage => ({
  id,
  group_id: 'g1',
  sender_id: 'u2',
  type: 'text',
  body: id,
  ref_type: null,
  ref_id: null,
  created_at,
});
jest.mock('./queries', () => ({
  fetchMessagesPage: jest.fn(async () => []),
  fetchMessagesSince: jest.fn(async () => []),
  sendMessage: jest.fn(async () => null),
  sendImageMessage: jest.fn(async () => null),
  uploadChatImage: jest.fn(async () => undefined),
  fetchChatImageUrl: jest.fn(async () => 'https://signed'),
  markRead: jest.fn(async () => undefined),
  fetchUnreadCounts: jest.fn(async () => ({})),
  fetchChatMuted: jest.fn(async () => false),
  setChatMuted: jest.fn(async () => undefined),
  fetchReplyMessages: jest.fn(async () => []),
  fetchChallengeGroupId: jest.fn(async (_c: unknown, id: string) => (id === 'c1' ? 'g1' : null)),
  fetchReplyRecords: jest.fn(async () => []),
  parseMessageRow: (r: unknown) => jest.requireActual('./queries').parseMessageRow(r),
}));

const lastEffect = () => (useEffect as jest.Mock).mock.calls.at(-1)?.[0] as () => (() => void) | void;
/** 마지막 훅 호출이 등록한 효과 n개(등록 순서대로) */
const lastEffects = (n: number) =>
  (useEffect as jest.Mock).mock.calls.slice(-n).map((c) => c[0] as () => (() => void) | void);
const flush = () => new Promise((r) => setTimeout(r, 0));
const KEY = JSON.stringify(['chat', 'messages', 'g1']);

beforeEach(() => {
  mockCache = {};
  mockReplyCache.clear();
  jest.clearAllMocks();
});

describe('chat hooks', () => {
  it('CHAT-R4: 메시지는 messages 키로 커서 페이지를 읽고, 자동 다시 읽기는 끈다', async () => {
    useChatMessages('g1');
    const o = mockUseInfiniteQuery.mock.calls.at(-1)?.[0] as {
      queryKey: unknown;
      queryFn: (c: { pageParam: unknown }) => Promise<unknown>;
      initialPageParam: unknown;
      staleTime: number;
      refetchOnWindowFocus: boolean;
    };
    expect(o.queryKey).toEqual(['chat', 'messages', 'g1']);
    expect(o.initialPageParam).toBeNull();
    expect(o.staleTime).toBe(Infinity);
    expect(o.refetchOnWindowFocus).toBe(false);
    await o.queryFn({ pageParam: { created_at: 't', id: 'x' } });
    expect(fetchMessagesPage).toHaveBeenCalledWith(mockClient, 'g1', { created_at: 't', id: 'x' });
  });

  it('CHAT-R1: 보내기는 messages 캐시에 넣고 기기에서 만든 id로 저장한다', async () => {
    mockCache[KEY] = { pages: [[]], pageParams: [null] } satisfies MessagePages;
    const sender = useSendMessage('g1', 'u1');
    expect(sender.send('안녕')).toBe(true);
    expect(sendMessage).toHaveBeenCalledWith(mockClient, { id: 'uuid-1', groupId: 'g1', senderId: 'u1', body: '안녕' });
    await flush();
    expect((mockCache[KEY] as MessagePages).pages[0]?.[0]).toEqual(expect.objectContaining({ status: 'sent' }));
    sender.retry('uuid-1');
    sender.remove('uuid-1');
    expect((mockCache[KEY] as MessagePages).pages[0]).toEqual([]);
  });

  it('GRP-R23: 보내기 실패 오류를 화면이 넘긴 onError로 알린다', async () => {
    mockCache[KEY] = { pages: [[]], pageParams: [null] } satisfies MessagePages;
    const denied = { code: '42501', message: 'rls' };
    (sendMessage as jest.Mock).mockRejectedValueOnce(denied);
    const onError = jest.fn();
    useSendMessage('g1', 'u1', onError).send('안녕');
    await flush();
    expect(onError).toHaveBeenCalledWith(denied);
  });

  it('CHAT-R5: 사진 보내기는 기기 파일 바이트를 올린 뒤 image 메시지로 저장한다', async () => {
    mockCache[KEY] = { pages: [[]], pageParams: [null] } satisfies MessagePages;
    const bytes = new ArrayBuffer(3);
    const originalFetch = globalThis.fetch;
    const fetchSpy = jest.fn(async () => ({ arrayBuffer: async () => bytes }) as unknown as Response);
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    try {
      const sender = useSendMessage('g1', 'u1');
      sender.sendImage('file:///p.jpg');
      await flush();
      await flush();
      expect(fetchSpy).toHaveBeenCalledWith('file:///p.jpg');
      expect(uploadChatImage).toHaveBeenCalledWith(mockClient, 'g1/uuid-1.jpg', bytes);
      expect(sendImageMessage).toHaveBeenCalledWith(mockClient, {
        id: 'uuid-1',
        groupId: 'g1',
        senderId: 'u1',
        imagePath: 'g1/uuid-1.jpg',
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('CHAT-R5: 사진 서명 URL은 image-url 키로 받고, 기기 사진을 보여 주는 동안은 받지 않는다', async () => {
    useChatImageUrl('g1/m1.jpg', true);
    const o = mockUseQuery.mock.calls.at(-1)?.[0] as {
      queryKey: unknown;
      queryFn: () => Promise<unknown>;
      enabled: boolean;
      staleTime: number;
    };
    expect(o.queryKey).toEqual(['chat', 'image-url', 'g1/m1.jpg']);
    expect(o.enabled).toBe(true);
    expect(o.staleTime).toBeLessThan(3600 * 1000);
    await expect(o.queryFn()).resolves.toBe('https://signed');
    expect(fetchChatImageUrl).toHaveBeenCalledWith(mockClient, 'g1/m1.jpg');
    useChatImageUrl('g1/m1.jpg', false);
    expect((mockUseQuery.mock.calls.at(-1)?.[0] as { enabled: boolean }).enabled).toBe(false);
  });

  it('CHAT-R3: Realtime 채널 group:{id}:messages로 INSERT를 받아 캐시에 합치고, 떠나면 해제', async () => {
    mockCache[KEY] = { pages: [[row('a', '2026-11-26T00:00:01Z')]], pageParams: [null] } satisfies MessagePages;
    const onReceived = jest.fn();
    const listeners: ((s: string) => void)[] = [];
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, l: (s: string) => void) => {
      listeners.push(l);
      return { remove };
    }) as never);
    useChatRealtime('g1', onReceived, false);
    const [channelEffect, loadedEffect] = lastEffects(2);
    const cleanup = channelEffect!() as () => void;
    expect(loadedEffect!()).toBeUndefined(); // 첫 조회 전이면 아무것도 하지 않는다
    expect(chatChannelName('g1')).toBe('group:g1:messages');
    expect(mockClient.channel).toHaveBeenCalledTimes(1);
    expect(mockClient.channel).toHaveBeenCalledWith(expect.stringMatching(/^group:g1:messages:.+$/));
    expect(mockChannel.onArgs).toEqual({
      event: 'INSERT',
      schema: 'public',
      table: 'messages',
      filter: 'group_id=eq.g1',
    });

    mockChannel.handler?.({ new: row('b', '2026-11-26T00:00:02Z') });
    expect((mockCache[KEY] as MessagePages).pages[0]?.map((m) => m.id)).toEqual(['b', 'a']);
    expect(onReceived).toHaveBeenCalledTimes(1);
    mockChannel.handler?.({ new: { nope: true } });
    expect(onReceived).toHaveBeenCalledTimes(1);

    // 채널이 붙으면(다시 붙어도) 빠진 메시지를 받는다
    (fetchMessagesSince as jest.Mock).mockResolvedValueOnce([row('c', '2026-11-26T00:00:03Z')]);
    mockChannel.status?.('SUBSCRIBED');
    await flush();
    expect(fetchMessagesSince).toHaveBeenCalledWith(mockClient, 'g1', '2026-11-26T00:00:02Z');
    expect((mockCache[KEY] as MessagePages).pages[0]?.map((m) => m.id)).toEqual(['c', 'b', 'a']);
    mockChannel.status?.('CHANNEL_ERROR');

    // 앱이 앞으로 오면 다시 받는다. 실패해도 던지지 않는다
    (fetchMessagesSince as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    listeners[0]?.('background');
    listeners[0]?.('active');
    await flush();
    expect(fetchMessagesSince).toHaveBeenCalledTimes(2);

    // 빠진 것이 너무 많으면 처음부터 다시 읽는다(최근 페이지 하나로 바꾼다)
    (fetchMessagesSince as jest.Mock).mockResolvedValueOnce(
      Array.from({ length: 100 }, (_, i) => row(`n${i}`, '2026-11-26T00:00:09Z')),
    );
    (fetchMessagesPage as jest.Mock).mockResolvedValueOnce([row('z', '2026-11-26T00:00:10Z')]);
    listeners[0]?.('active');
    await flush();
    expect(fetchMessagesPage).toHaveBeenCalledWith(mockClient, 'g1', null);
    expect(mockCache[KEY]).toEqual({ pages: [[row('z', '2026-11-26T00:00:10Z')]], pageParams: [null] });
    (fetchMessagesPage as jest.Mock).mockClear();

    // 서버 행이 없으면 최근 페이지를 받는다
    mockCache[KEY] = { pages: [[]], pageParams: [null] } satisfies MessagePages;
    listeners[0]?.('active');
    await flush();
    expect(fetchMessagesPage).toHaveBeenCalledWith(mockClient, 'g1', null);

    cleanup();
    expect(remove).toHaveBeenCalled();
    expect(mockClient.removeChannel).toHaveBeenCalledWith(mockChannel);
  });

  it('SOC-R12: Realtime 메시지는 내가 차단한 사람이면 접어서 합치고, 시스템 메시지는 서버에서 다시 받는다', async () => {
    mockCache[KEY] = { pages: [[row('a', '2026-11-26T00:00:01Z')]], pageParams: [null] } satisfies MessagePages;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((() => ({ remove: jest.fn() })) as never);
    // 내 차단 목록(useMyBlocks)이 u2를 돌려준다
    mockUseQuery.mockImplementationOnce((o: unknown) => ({
      ...(o as object),
      data: [{ userId: 'u2', nickname: null, avatarUrl: null, blockedAt: 't' }],
    }));
    const onReceived = jest.fn();
    useChatRealtime('g1', onReceived, false);
    lastEffects(2)[0]!();

    mockChannel.handler?.({ new: row('b', '2026-11-26T00:00:02Z') });
    expect((mockCache[KEY] as MessagePages).pages[0]?.[0]).toEqual(
      expect.objectContaining({ id: 'b', is_blocked_sender: true }),
    );
    mockChannel.handler?.({ new: { ...row('c', '2026-11-26T00:00:03Z'), sender_id: 'u3' } });
    expect((mockCache[KEY] as MessagePages).pages[0]?.[0]).toEqual(
      expect.objectContaining({ id: 'c', is_blocked_sender: false }),
    );

    // 활동 소식(보낸 사람 없음)은 바로 합치지 않고 chat_messages에서 다시 받는다
    (fetchMessagesSince as jest.Mock).mockResolvedValueOnce([
      { ...row('s', '2026-11-26T00:00:04Z'), sender_id: null, type: 'system', is_blocked_sender: true },
    ]);
    mockChannel.handler?.({ new: { ...row('s', '2026-11-26T00:00:04Z'), sender_id: null, type: 'system' } });
    await flush();
    expect(fetchMessagesSince).toHaveBeenCalledWith(mockClient, 'g1', '2026-11-26T00:00:03Z');
    expect((mockCache[KEY] as MessagePages).pages[0]?.[0]).toEqual(
      expect.objectContaining({ id: 's', is_blocked_sender: true }),
    );
  });

  it('CHAT-R3: 같은 그룹 채팅이 두 번 열려도 마운트마다 다른 채널을 쓴다', () => {
    useChatRealtime('g1', jest.fn(), true);
    const first = lastEffects(2)[0]!() as () => void;
    useChatRealtime('g1', jest.fn(), true);
    lastEffects(2)[0]!();
    const topics = (mockClient.channel.mock.calls as unknown as [string][]).map((c) => c[0]);
    expect(topics).toHaveLength(2);
    expect(topics[0]).toMatch(/^group:g1:messages:.+$/);
    expect(topics[1]).toMatch(/^group:g1:messages:.+$/);
    expect(topics[0]).not.toBe(topics[1]);
    first();
    expect(mockClient.removeChannel).toHaveBeenCalledTimes(1);
  });

  it('CHAT-R3: 첫 조회가 끝나기 전에 온 메시지도 목록에 들어감', async () => {
    const onReceived = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((() => ({ remove: jest.fn() })) as never);
    useChatRealtime('g1', onReceived, false);
    const [channelEffect, loadedEffect] = lastEffects(2);
    channelEffect!();
    loadedEffect!();
    // 캐시가 없는 동안 온 INSERT와 먼저 온 SUBSCRIBED
    mockChannel.handler?.({ new: row('b', '2026-11-26T00:00:02Z') });
    mockChannel.status?.('SUBSCRIBED');
    await flush();
    expect(fetchMessagesSince).not.toHaveBeenCalled();

    // 첫 조회 결과(b를 읽기 전 시점)가 캐시에 들어오고 화면이 다시 그려진다
    mockCache[KEY] = { pages: [[row('a', '2026-11-26T00:00:01Z')]], pageParams: [null] } satisfies MessagePages;
    (fetchMessagesSince as jest.Mock).mockResolvedValueOnce([row('b', '2026-11-26T00:00:02Z')]);
    useChatRealtime('g1', onReceived, true);
    lastEffects(2)[1]!();
    await flush();
    expect(fetchMessagesSince).toHaveBeenCalledWith(mockClient, 'g1', '2026-11-26T00:00:01Z');
    expect((mockCache[KEY] as MessagePages).pages[0]?.map((m) => m.id)).toEqual(['b', 'a']);
    expect(onReceived).toHaveBeenCalled();
  });

  it('CHAT-R12: 열면 읽음 갱신, 갱신하면 안 읽은 수를 다시 읽고, 떠나면 밀린 것을 보낸다', async () => {
    const touch = useMarkRead('g1', true);
    const cleanup = lastEffect()() as () => void;
    await flush();
    expect(markRead).toHaveBeenCalledWith(mockClient, 'g1');
    expect(mockQc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['chat', 'unread'] });
    touch();
    cleanup();
    await flush();
    expect(markRead).toHaveBeenCalledTimes(2);
  });

  it('CHAT-R12: 채팅 위에 다른 화면이 열려 있으면(포커스 없음) 읽음 갱신을 하지 않는다', () => {
    jest.useFakeTimers();
    try {
      const hidden = useMarkRead('g1', false);
      expect(lastEffect()()).toBeUndefined();
      hidden();
      jest.advanceTimersByTime(10_000);
      expect(markRead).not.toHaveBeenCalled();

      // 보다가 다른 화면이 열리면(포커스 잃음) 그 뒤 새 메시지로는 갱신하지 않는다
      const touch = useMarkRead('g1', true);
      const blur = lastEffect()() as () => void;
      expect(markRead).toHaveBeenCalledTimes(1);
      blur();
      touch();
      jest.advanceTimersByTime(10_000);
      touch();
      expect(markRead).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('CHAT-R12: 안 읽은 수는 unread 키로 읽는다', async () => {
    useUnreadCounts();
    const o = mockUseQuery.mock.calls.at(-1)?.[0] as { queryKey: unknown; queryFn: () => Promise<unknown> };
    expect(o.queryKey).toEqual(['chat', 'unread']);
    await o.queryFn();
    expect(fetchUnreadCounts).toHaveBeenCalledWith(mockClient);
  });

  it('CHAT-R10: 채팅 알림 상태는 muted 키, 바꾸면 그 값으로 캐시를 바꾼다', async () => {
    useChatMuted('g1', 'u1');
    const q = mockUseQuery.mock.calls.at(-1)?.[0] as {
      queryKey: unknown;
      queryFn: () => Promise<unknown>;
      enabled: boolean;
    };
    expect(q.queryKey).toEqual(['chat', 'muted', 'g1']);
    expect(q.enabled).toBe(true);
    await q.queryFn();
    expect(fetchChatMuted).toHaveBeenCalledWith(mockClient, 'g1', 'u1');
    useChatMuted('g1', null);
    expect((mockUseQuery.mock.calls.at(-1)?.[0] as { enabled: boolean }).enabled).toBe(false);

    useSetChatMuted('g1');
    const m = mockUseMutation.mock.calls.at(-1)?.[0] as {
      mutationFn: (v: boolean) => Promise<void>;
      onSuccess: (d: void, v: boolean) => void;
    };
    await m.mutationFn(true);
    expect(setChatMuted).toHaveBeenCalledWith(mockClient, 'g1', true);
    m.onSuccess(undefined, true);
    expect(mockCache[JSON.stringify(['chat', 'muted', 'g1'])]).toBe(true);
  });

  it('CHAT-R8: 보고 있는 그룹을 기록하고, 떠나면(같은 그룹일 때만) 지운다', () => {
    useViewingChat('g1', true);
    const cleanup = lastEffect()() as () => void;
    expect(viewingChatGroupId()).toBe('g1');
    cleanup();
    expect(viewingChatGroupId()).toBeNull();

    useViewingChat('g1', true);
    const cleanupG1 = lastEffect()() as () => void;
    useChatViewingStore.getState().setViewing('g2');
    cleanupG1();
    expect(viewingChatGroupId()).toBe('g2');

    useViewingChat(null, true);
    expect(lastEffect()()).toBeUndefined();
  });

  it('CHAT-R8: 채팅 위에 다른 화면이 열리면(포커스 잃음) 보는 중이 아니다', () => {
    useChatViewingStore.getState().setViewing(null);
    useViewingChat('g1', true);
    const blur = lastEffect()() as () => void;
    expect(viewingChatGroupId()).toBe('g1');
    blur();
    useViewingChat('g1', false);
    expect(lastEffect()()).toBeUndefined();
    expect(viewingChatGroupId()).toBeNull();
  });

  it('CHAT-R19: 붙은 것은 불러온 채팅 행을 먼저 쓰고, 없는 것만 묶어서 한 번 읽음(폴링 없음)', async () => {
    const loaded = row('m1', '2026-12-03T00:00:00Z');
    const replies: ChatMessage[] = [
      { ...row('a', '2026-12-03T00:01:00Z'), reply_kind: 'message', reply_to_message_id: 'm1' },
      { ...row('b', '2026-12-03T00:02:00Z'), reply_kind: 'message', reply_to_message_id: 'm0' },
      { ...row('c', '2026-12-03T00:03:00Z'), reply_kind: 'record', reply_to_record_id: 'r1' },
      { ...row('d', '2026-12-03T00:04:00Z'), reply_kind: 'message', reply_to_message_id: null },
    ];
    const nameOf = () => '엄마';
    const lookup = useReplyLookup('g1', [loaded, ...replies], { kind: 'record', id: 'r2' }, nameOf);
    const [msgQueries, recQueries] = mockUseQueries.mock.calls.slice(-2).map((c) => c[0].queries);
    // 불러온 m1은 읽지 않고 m0만, 기록은 r1과 입력창 위 r2를 함께
    expect(msgQueries!.map((q) => q.queryKey)).toEqual([['chat', 'reply-messages', 'g1', 'm0']]);
    expect(recQueries!.map((q) => q.queryKey)).toEqual([['chat', 'reply-records', 'r1', 'r2']]);
    for (const q of [...msgQueries!, ...recQueries!]) expect(q.refetchInterval).toBeUndefined();
    await msgQueries![0]!.queryFn();
    await recQueries![0]!.queryFn();
    expect(fetchReplyMessages).toHaveBeenCalledWith(mockClient, 'g1', ['m0']);
    expect(fetchReplyRecords).toHaveBeenCalledWith(mockClient, ['r1', 'r2']);
    // 아직 읽지 않았으면 모름(undefined), 불러온 행은 바로
    expect(lookup.message('m1')).toBe(loaded);
    expect(lookup.message('m0')).toBeUndefined();
    expect(lookup.record('r1')).toBeUndefined();
    expect(lookup.nameOf('u2')).toBe('엄마');

    // 읽은 뒤: 결과에 없으면 null(볼 수 없음), 실패는 LOOKUP_FAILED
    const rec = {
      id: 'r1',
      user_id: 'u3',
      challenge_id: 'c1',
      day_key: '2026-12-03',
      captured_at: 't',
      title: '헬스',
      thumbUrl: null,
    };
    mockReplyCache.set(JSON.stringify(['chat', 'reply-messages', 'g1', 'm0']), {
      data: [row('m0', '2026-12-02T00:00:00Z')],
      isError: false,
    });
    mockReplyCache.set(JSON.stringify(['chat', 'reply-records', 'r1', 'r2']), { data: undefined, isError: true });
    const after = useReplyLookup('g1', [loaded, ...replies], { kind: 'record', id: 'r2' }, nameOf);
    expect(after.message('m0')).toMatchObject({ id: 'm0' });
    expect(after.record('r1')).toBe(LOOKUP_FAILED);
    mockReplyCache.set(JSON.stringify(['chat', 'reply-records', 'r1', 'r2']), { data: [rec], isError: false });
    const third = useReplyLookup('g1', [loaded, ...replies], { kind: 'record', id: 'r2' }, nameOf);
    expect(third.record('r1')).toEqual(rec);
    // 읽었는데 결과에 없으면 볼 수 없음
    expect(third.record('r2')).toBeNull();

    // 답장이 없으면 읽지 않는다
    mockReplyCache.clear();
    useReplyLookup('g1', [loaded], null, nameOf);
    expect(mockUseQueries.mock.calls.slice(-2).map((c) => c[0].queries)).toEqual([[], []]);
  });

  it('CHAT-R19: 새 답장이 오거나 이전 대화를 불러와도 이미 보이던 미리보기는 그대로이고 읽은 id는 다시 읽지 않음', () => {
    mockReplyCache.set(JSON.stringify(['chat', 'reply-messages', 'g1', 'm0']), {
      data: [row('m0', '2026-12-02T00:00:00Z')],
      isError: false,
    });
    // 지난번에 읽었는데 결과에 없던 id(볼 수 없음)도 다시 읽지 않는다
    mockReplyCache.set(JSON.stringify(['chat', 'reply-messages', 'g1', 'm7']), { data: [], isError: false });
    const replies: ChatMessage[] = [
      { ...row('b', '2026-12-03T00:02:00Z'), reply_kind: 'message', reply_to_message_id: 'm0' },
      { ...row('c', '2026-12-03T00:02:30Z'), reply_kind: 'message', reply_to_message_id: 'm7' },
      // 새로 온 답장
      { ...row('e', '2026-12-03T00:05:00Z'), reply_kind: 'message', reply_to_message_id: 'm8' },
    ];
    const lookup = useReplyLookup('g1', replies, null, () => '엄마');
    const msgQueries = mockUseQueries.mock.calls.at(-2)![0].queries;
    // 앞서 읽은 묶음은 계속 보고(차단 때 고친 값도 따라옴), 새 id만 새 묶음으로 읽는다
    expect(msgQueries.map((q) => q.queryKey)).toEqual([
      ['chat', 'reply-messages', 'g1', 'm0'],
      ['chat', 'reply-messages', 'g1', 'm7'],
      ['chat', 'reply-messages', 'g1', 'm8'],
    ]);
    expect(lookup.message('m0')).toMatchObject({ id: 'm0' });
    expect(lookup.message('m7')).toBeNull();
    expect(lookup.message('m8')).toBeUndefined();
    // 다른 그룹의 미리보기 묶음은 보지 않는다
    mockReplyCache.set(JSON.stringify(['chat', 'reply-messages', 'g2', 'x1']), { data: [], isError: false });
    useReplyLookup('g1', replies, null, () => '엄마');
    expect(mockUseQueries.mock.calls.at(-2)![0].queries.map((q) => q.queryKey[2])).not.toContain('g2');
  });

  it('CHAT-R19: 하루 영상의 [답장]은 챌린지 그룹 채팅을 열고 기록을 붙임', async () => {
    const router = { push: jest.fn() };
    await expect(openReplyToChallengeRecord(router, 'c1', 'r1')).resolves.toBe(true);
    expect(router.push).toHaveBeenCalledWith('/group/g1?replyRecord=r1');
    // 그룹을 볼 수 없으면 열지 않는다
    await expect(openReplyToChallengeRecord(router, 'c9', 'r1')).resolves.toBe(false);
    expect(router.push).toHaveBeenCalledTimes(1);
  });
});
