import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

// 마지막에 쓴 카메라 방향을 기기에 남겨 다음 촬영 때 그 방향으로 연다(REC-R15, 05-records 설계: Zustand persist).
export const CAMERA_PREFS_STORAGE_KEY = 'booting.camera-prefs';

export type CameraDirection = 'front' | 'back';

type CameraPrefsState = {
  position: CameraDirection;
  toggle: () => void;
};

export const useCameraPrefs = create<CameraPrefsState>()(
  persist(
    (set) => ({
      position: 'back',
      toggle: () => set((s) => ({ position: s.position === 'back' ? 'front' : 'back' })),
    }),
    {
      name: CAMERA_PREFS_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ position: s.position }),
    },
  ),
);
