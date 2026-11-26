import AsyncStorage from '@react-native-async-storage/async-storage';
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
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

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

  it('REC-R14: 촬영 전 화면이라 열 때마다 새로 읽는다(제한 안내가 낡지 않게)', () => {
    useRecordContext('c1', 'u1');
    expect(lastQuery()).toMatchObject({ staleTime: 0, refetchOnMount: 'always' });
  });

  it('REC-R14: 오프라인이면 마지막으로 읽은 문맥으로 찍을 수 있게 하루 동안 남겨 둔다(비행기 모드에서 무한 로딩 방지)', () => {
    useRecordContext('c1', 'u1');
    expect(lastQuery()).toMatchObject({ gcTime: 24 * 60 * 60 * 1000 });
  });

  it('REC-R6: 촬영 화면에서 읽은 문맥도 사용자별 키로 기기에 저장함', async () => {
    await AsyncStorage.clear();
    const ctx = { challengeId: 'c1', title: '헬스' };
    jest.mocked(fetchRecordContext).mockResolvedValueOnce(ctx as never);
    useRecordContext('c1', 'u1');
    await expect(lastQuery().queryFn()).resolves.toEqual(ctx);
    expect(await AsyncStorage.getAllKeys()).toEqual(['booting.record-context.u1.c1']);
  });
});
