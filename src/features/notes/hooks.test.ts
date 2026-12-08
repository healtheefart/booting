import { createSignedUrlMap } from '@/src/lib/storage-urls';

import { useNoteDetails } from './hooks';
import { fetchNoteDetails, type NoteDetail } from './queries';
import { noteKeys } from './queryKeys';

// 훅 연결부가 키와 읽기 함수에 이어졌는지 확인한다. 쿼리 라이브러리와 서버 호출은 가짜로 바꾼다.
const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
let mockResults: Record<string, unknown> = {};
const mockUseQuery = jest.fn((o: { queryKey: unknown }) => ({ data: mockResults[JSON.stringify(o.queryKey)] }));
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: { queryKey: unknown }) => mockUseQuery(o),
}));
jest.mock('./queries', () => ({
  ...jest.requireActual('./queries'),
  fetchNoteDetails: jest.fn(async () => ({})),
}));
jest.mock('@/src/lib/storage-urls', () => ({ createSignedUrlMap: jest.fn(async () => ({})) }));

type QueryOptions = { queryKey: unknown; queryFn: () => Promise<unknown>; enabled?: boolean; staleTime?: number };
const queries = () => mockUseQuery.mock.calls.map((c) => c[0] as unknown as QueryOptions);

const detail: NoteDetail = {
  id: 'n1',
  senderId: 'u1',
  audience: 'all',
  expiresAt: '2026-12-09T00:00:00Z',
  body: '뭐해?',
  recipients: [
    { recipientId: 'u2', repliedAt: '2026-12-08T00:00:00Z', videoPath: 'g/notes/n1/u2-c.mp4', memo: null },
    { recipientId: 'u3', repliedAt: null, videoPath: null, memo: null },
  ],
};

beforeEach(() => {
  mockUseQuery.mockClear();
  mockResults = {};
});

describe('useNoteDetails', () => {
  const messages = [
    { id: 'm1', type: 'note', note_id: 'n1' },
    { id: 'm2', type: 'note_reply', note_id: 'n1' },
    { id: 'm3', type: 'text', note_id: null },
  ];

  it('CHAT-R16: 보이는 쪽지 묶음으로 상세를 한 번 읽고, 답장 영상 경로를 서명한다', async () => {
    mockResults[JSON.stringify(noteKeys.details('g1', ['n1'], ['m2']))] = { n1: detail };
    mockResults[JSON.stringify(noteKeys.videos(['g/notes/n1/u2-c.mp4']))] = { 'g/notes/n1/u2-c.mp4': 'https://u' };
    const r = useNoteDetails('g1', messages, true);
    expect(r).toEqual({ details: { n1: detail }, videoUrls: { 'g/notes/n1/u2-c.mp4': 'https://u' } });
    const [details, videos] = queries();
    expect(details!.queryKey).toEqual(noteKeys.details('g1', ['n1'], ['m2']));
    expect(details!.enabled).toBe(true);
    await details!.queryFn();
    expect(fetchNoteDetails).toHaveBeenCalledWith(mockClient, ['n1']);
    expect(videos!.enabled).toBe(true);
    expect(videos!.staleTime).toBeLessThan(3600 * 1000);
    await videos!.queryFn();
    expect(createSignedUrlMap).toHaveBeenCalledWith(mockClient, 'records', ['g/notes/n1/u2-c.mp4']);
  });

  it('CHAT-R16: 화면 포커스가 없거나 쪽지가 없으면 읽지 않는다(폴링 없음)', () => {
    const r = useNoteDetails('g1', messages, false);
    expect(r).toEqual({ details: {}, videoUrls: {} });
    expect(queries().map((q) => q.enabled)).toEqual([false, false]);
    mockUseQuery.mockClear();
    useNoteDetails('g1', [{ id: 'm3', type: 'text' }], true);
    expect(queries().map((q) => q.enabled)).toEqual([false, false]);
  });
});
