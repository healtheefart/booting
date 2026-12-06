import { sendMessage } from '@/src/features/chat';

import { useDirectRoom, useDirectRooms, useFirstSend, useMutedRoomIds, useRoomTitles } from './hooks';
import { ensureDirectRoom, fetchDirectRooms, fetchMutedRoomIds, findDirectRoom } from './queries';

// groups·social index가 끌어오는 네이티브 저장소는 가짜로 바꾼다.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// 훅 연결부가 키와 읽기·쓰기 함수에 이어졌는지 확인한다. 쿼리 라이브러리와 서버 호출은 가짜로 바꾼다.
const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
let mockResults: Record<string, unknown> = {};
const mockUseQuery = jest.fn((o: { queryKey: unknown }) => ({ data: mockResults[JSON.stringify(o.queryKey)] }));
const mockQc = { setQueryData: jest.fn(), invalidateQueries: jest.fn(async () => undefined) };
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: { queryKey: unknown }) => mockUseQuery(o),
  useQueryClient: () => mockQc,
}));
jest.mock('react', () => ({ ...jest.requireActual('react'), useMemo: (f: () => unknown) => f() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));
jest.mock('@/src/features/chat', () => ({ sendMessage: jest.fn(async () => null) }));
jest.mock('./queries', () => ({
  findDirectRoom: jest.fn(async () => 'd1'),
  ensureDirectRoom: jest.fn(async () => 'd1'),
  fetchDirectRooms: jest.fn(async () => ({})),
  fetchMutedRoomIds: jest.fn(async () => []),
}));

type QueryOptions = { queryKey: unknown; queryFn: () => Promise<unknown>; enabled?: boolean };
const queries = () => mockUseQuery.mock.calls.map((c) => c[0] as unknown as QueryOptions);
const lastQuery = () => queries().at(-1) as QueryOptions;

beforeEach(() => {
  jest.clearAllMocks();
  mockResults = {};
});

describe('direct hooks', () => {
  it('GRP-R21: useDirectRoom은 find로 읽기만 하고, ensure를 부를 때만 방을 만든다', async () => {
    const r = useDirectRoom('u2');
    expect(lastQuery().queryKey).toEqual(['direct', 'find', 'u2']);
    expect(lastQuery().enabled).toBe(true);
    expect(r.roomId).toBeNull();
    await lastQuery().queryFn();
    expect(findDirectRoom).toHaveBeenCalledWith(mockClient, 'u2');
    expect(ensureDirectRoom).not.toHaveBeenCalled();

    await expect(r.ensure()).resolves.toBe('d1');
    expect(ensureDirectRoom).toHaveBeenCalledWith(mockClient, 'u2');
    expect(mockQc.setQueryData).toHaveBeenCalledWith(['direct', 'find', 'u2'], 'd1');
    // 새 방이 그룹 탭 목록에 보이게 다시 읽는다
    expect(mockQc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['groups', 'list'] });

    mockResults[JSON.stringify(['direct', 'find', 'u2'])] = 'd9';
    expect(useDirectRoom('u2').roomId).toBe('d9');
    useDirectRoom('');
    expect(lastQuery().enabled).toBe(false);
  });

  it('GRP-R21: useFirstSend는 보낼 때 처음 ensure로 방을 만들고 그 방에 기기 id로 저장한다', async () => {
    const send = useFirstSend('u2', 'u1');
    expect(ensureDirectRoom).not.toHaveBeenCalled();
    await expect(send('안녕')).resolves.toEqual({ ok: true, roomId: 'd1' });
    expect(ensureDirectRoom).toHaveBeenCalledWith(mockClient, 'u2');
    expect(sendMessage).toHaveBeenCalledWith(mockClient, { id: 'uuid-1', groupId: 'd1', senderId: 'u1', body: '안녕' });
  });

  it('GRP-R24: useDirectRooms는 1대1 방 id들(정렬)로 읽고, 나·방이 없으면 읽지 않는다', async () => {
    useDirectRooms('u1', ['d2', 'd1']);
    expect(lastQuery().queryKey).toEqual(['direct', 'rooms', 'd1', 'd2']);
    expect(lastQuery().enabled).toBe(true);
    await lastQuery().queryFn();
    expect(fetchDirectRooms).toHaveBeenCalledWith(mockClient, 'u1', ['d1', 'd2']);
    useDirectRooms(null, ['d1']);
    expect(lastQuery().enabled).toBe(false);
    useDirectRooms('u1', []);
    expect(lastQuery().enabled).toBe(false);
  });

  it('CHAT-R17: useMutedRoomIds는 내 id로만 읽는다', async () => {
    useMutedRoomIds('u1');
    expect(lastQuery().queryKey).toEqual(['direct', 'muted']);
    await lastQuery().queryFn();
    expect(fetchMutedRoomIds).toHaveBeenCalledWith(mockClient, 'u1');
    useMutedRoomIds(null);
    expect(lastQuery().enabled).toBe(false);
  });

  it('GRP-R24: useRoomTitles는 내 방 목록과 1대1 방 정보로 방 id → 이름을 만든다', () => {
    mockResults[JSON.stringify(['groups', 'list'])] = [
      { id: 'g1', kind: 'group', name: '우리 가족', created_at: 'x' },
      { id: 'd1', kind: 'direct', name: null, created_at: 'x' },
    ];
    mockResults[JSON.stringify(['direct', 'rooms', 'd1'])] = {
      d1: { partnerId: 'u2', nickname: '엄마', avatar_url: null, left: false, deleted: false, closed: false },
    };
    expect(useRoomTitles('u1')).toEqual({ g1: '우리 가족', d1: '엄마' });
    mockResults = {};
    expect(useRoomTitles('u1')).toEqual({});
  });
});
