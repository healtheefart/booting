import AsyncStorage from '@react-native-async-storage/async-storage';
import { CAMERA_PREFS_STORAGE_KEY, useCameraPrefs } from './camera-prefs';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(async () => {
  useCameraPrefs.setState({ position: 'back' });
  await AsyncStorage.clear();
});

describe('useCameraPrefs', () => {
  it('REC-R15: 처음에는 후면 카메라로 연다', () => {
    expect(useCameraPrefs.getState().position).toBe('back');
  });

  it('REC-R15: 전환하면 마지막으로 쓴 방향을 기억한다', () => {
    useCameraPrefs.getState().toggle();
    expect(useCameraPrefs.getState().position).toBe('front');
    useCameraPrefs.getState().toggle();
    expect(useCameraPrefs.getState().position).toBe('back');
  });

  it('REC-R15: 방향은 기기 저장소에 남아 다음 촬영 때 이어진다', async () => {
    useCameraPrefs.getState().toggle();
    await Promise.resolve();
    await Promise.resolve();
    const stored = await AsyncStorage.getItem(CAMERA_PREFS_STORAGE_KEY);
    expect(JSON.parse(stored as string).state).toEqual({ position: 'front' });
  });
});
