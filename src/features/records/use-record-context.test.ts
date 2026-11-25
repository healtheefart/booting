import { fetchRecordContext } from './record-context';
import { recordKeys } from './queryKeys';
import { useRecordContext } from './use-record-context';

const mockClient = { tag: 'client' };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
const mockUseQuery = jest.fn((o: unknown) => o);
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (o: unknown) => mockUseQuery(o),
}));
jest.mock('./record-context', () => ({ fetchRecordContext: jest.fn(async () => null) }));

type QueryOptions = { queryKey: unknown; queryFn: () => Promise<unknown>; enabled: boolean; retry: boolean };
const lastQuery = () => mockUseQuery.mock.calls.at(-1)?.[0] as QueryOptions;

describe('useRecordContext', () => {
  it('REC-R5: 챌린지·사용자 아래 키로 읽고 같은 클라이언트로 부른다', async () => {
    useRecordContext('c1', 'u1');
    expect(lastQuery().queryKey).toEqual(recordKeys.context('c1', 'u1'));
    expect(lastQuery().enabled).toBe(true);
    await lastQuery().queryFn();
    expect(fetchRecordContext).toHaveBeenCalledWith(mockClient, 'c1', 'u1');
  });

  it('REC-R5: 사용자를 아직 모르면 읽지 않는다', () => {
    useRecordContext('c1', null);
    expect(lastQuery().enabled).toBe(false);
  });

  it('REC-R14: 촬영 전 화면이라 매번 새로 읽는다(제한 안내가 낡지 않게)', () => {
    useRecordContext('c1', 'u1');
    expect(lastQuery()).toMatchObject({ gcTime: 0 });
  });
});
