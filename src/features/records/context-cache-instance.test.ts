import AsyncStorage from '@react-native-async-storage/async-storage';

import { clearRecordContextCache, recordContextLoader, usePrefetchRecordContexts } from './context-cache-instance';
import { pruneLastValues } from './last-values-instance';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));
// 렌더러 없이 훅을 부른다: 효과는 바로 돌리고, 쿼리 클라이언트·미리 받기·지난 입력값 정리는 가짜로 둔다.
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: (f: () => void) => f(),
}));
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => ({}),
}));
jest.mock('./context-cache', () => ({
  ...jest.requireActual('./context-cache'),
  prefetchRecordContexts: jest.fn(async () => undefined),
}));
jest.mock('./last-values-instance', () => ({ pruneLastValues: jest.fn(async () => undefined) }));

const prune = pruneLastValues as jest.MockedFunction<typeof pruneLastValues>;

beforeEach(() => {
  prune.mockClear();
});

describe('촬영 문맥 기기 저장 연결부', () => {
  it('REC-R6: 로그아웃하면 기기에 저장한 촬영 문맥을 지움(앱 전체 저장소)', async () => {
    await AsyncStorage.clear();
    await recordContextLoader.cache.save('u1', 'c1', { challengeId: 'c1' } as never);
    await AsyncStorage.setItem('booting.camera-prefs', '{}');
    await clearRecordContextCache();
    expect(await AsyncStorage.getAllKeys()).toEqual(['booting.camera-prefs']);
  });

  it('REC-R19: 챌린지 목록을 아직 받지 못했으면 지난 입력값을 지우지 않음', () => {
    usePrefetchRecordContexts('u1', [], 0);
    usePrefetchRecordContexts('u1', ['c1'], 0);
    usePrefetchRecordContexts(null, ['c1'], 123);
    expect(prune).not.toHaveBeenCalled();
  });

  it('REC-R19: 목록을 받으면 목록에 남은 챌린지만 남기고, 빈 목록이면 모두 지움', () => {
    usePrefetchRecordContexts('u1', ['c1', 'c2'], 123);
    expect(prune).toHaveBeenLastCalledWith('u1', ['c1', 'c2']);
    usePrefetchRecordContexts('u1', [], 456);
    expect(prune).toHaveBeenLastCalledWith('u1', []);
    expect(prune).toHaveBeenCalledTimes(2);
  });

  it('REC-R19: 지난 입력값 정리에 실패해도 던지지 않음', async () => {
    prune.mockRejectedValueOnce(new Error('disk'));
    expect(() => usePrefetchRecordContexts('u1', ['c1'], 1)).not.toThrow();
    await Promise.resolve();
  });
});
