import AsyncStorage from '@react-native-async-storage/async-storage';

import { clearRecordContextCache, recordContextLoader } from './context-cache-instance';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({}) }));

describe('촬영 문맥 기기 저장 연결부', () => {
  it('REC-R6: 로그아웃하면 기기에 저장한 촬영 문맥을 지움(앱 전체 저장소)', async () => {
    await AsyncStorage.clear();
    await recordContextLoader.cache.save('u1', 'c1', { challengeId: 'c1' } as never);
    await AsyncStorage.setItem('booting.camera-prefs', '{}');
    await clearRecordContextCache();
    expect(await AsyncStorage.getAllKeys()).toEqual(['booting.camera-prefs']);
  });
});
