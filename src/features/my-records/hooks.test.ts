import { fetchDayClips, fetchMonth, fetchRecordsPage } from './queries';
import { myRecordsKeys } from './queryKeys';
import {
  useDayClips,
  useInvalidateOnUploaded,
  useMonthRecords,
  usePrefetchAdjacentMonths,
  useRecordsList,
} from './hooks';

const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));

const mockUseQuery = jest.fn((o: unknown) => o);
const mockUseInfiniteQuery = jest.fn((o: unknown) => o);
const mockPrefetch = jest.fn();
const mockInvalidate = jest.fn();
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: unknown) => mockUseQuery(o),
  useInfiniteQuery: (o: unknown) => mockUseInfiniteQuery(o),
  useQueryClient: () => ({ prefetchQuery: mockPrefetch, invalidateQueries: mockInvalidate }),
}));

let mockOnUploaded: ((ids: string[]) => void) | null = null;
jest.mock('@/src/features/records', () => ({
  useOnRecordsUploaded: (cb: (ids: string[]) => void) => {
    mockOnUploaded = cb;
  },
}));

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: (fn: () => void) => fn(),
  useCallback: (fn: unknown) => fn,
}));

jest.mock('./queries', () => ({
  RECORDS_PAGE_SIZE: 20,
  fetchMonth: jest.fn(async () => []),
  fetchRecordsPage: jest.fn(async () => ({ rows: [], urls: {}, nextCursor: null })),
  fetchDayClips: jest.fn(async () => ({ rows: [], urls: {} })),
}));

type Opts = {
  queryKey: unknown;
  queryFn: (ctx?: { pageParam: unknown }) => Promise<unknown>;
  enabled?: boolean;
  initialPageParam?: unknown;
  getNextPageParam?: (last: { nextCursor: unknown }) => unknown;
};
const last = (m: jest.Mock) => m.mock.calls.at(-1)?.[0] as Opts;

describe('my-records hooks', () => {
  it('MY-R3: 달 기록은 달 키로 읽는다', async () => {
    useMonthRecords('2026-11');
    const o = last(mockUseQuery);
    expect(o.queryKey).toEqual(myRecordsKeys.month('2026-11'));
    await o.queryFn();
    expect(fetchMonth).toHaveBeenCalledWith(mockClient, '2026-11');
  });

  it('MY-R3: 앞뒤 달을 미리 불러온다', async () => {
    mockPrefetch.mockClear();
    usePrefetchAdjacentMonths('2026-12');
    expect(mockPrefetch.mock.calls.map((c) => (c[0] as Opts).queryKey)).toEqual([
      myRecordsKeys.month('2026-11'),
      myRecordsKeys.month('2027-01'),
    ]);
    await (mockPrefetch.mock.calls[0]?.[0] as Opts).queryFn();
    expect(fetchMonth).toHaveBeenLastCalledWith(mockClient, '2026-11');
  });

  it('MY-R2: 목록은 커서로 이어 읽고 커서가 null이면 끝이다', async () => {
    useRecordsList();
    const o = last(mockUseInfiniteQuery);
    expect(o.queryKey).toEqual(myRecordsKeys.page);
    expect(o.initialPageParam).toBeNull();
    expect(o.enabled).toBe(true);
    useRecordsList(false);
    expect(last(mockUseInfiniteQuery).enabled).toBe(false);
    await o.queryFn({ pageParam: { capturedAt: 'T', id: 'x' } });
    expect(fetchRecordsPage).toHaveBeenCalledWith(mockClient, { capturedAt: 'T', id: 'x' });
    expect(o.getNextPageParam?.({ nextCursor: null })).toBeUndefined();
    expect(o.getNextPageParam?.({ nextCursor: { capturedAt: 'T', id: 'y' } })).toEqual({ capturedAt: 'T', id: 'y' });
  });

  it('MY-R4: 날짜 상세는 날짜 키로 읽고 형식이 틀리면 읽지 않는다', async () => {
    useDayClips('2026-11-25');
    const o = last(mockUseQuery);
    expect(o.queryKey).toEqual(myRecordsKeys.day('2026-11-25'));
    expect(o.enabled).toBe(true);
    await o.queryFn();
    expect(fetchDayClips).toHaveBeenCalledWith(mockClient, '2026-11-25');
    useDayClips('bad');
    expect(last(mockUseQuery).enabled).toBe(false);
  });

  it('MY-R7: 기록이 서버에 올라가면 내 기록 쿼리를 모두 무효화한다', () => {
    useInvalidateOnUploaded();
    mockOnUploaded?.(['c1']);
    expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: myRecordsKeys.all });
  });
});
