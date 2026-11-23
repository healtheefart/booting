import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

// 로그인 전에 받은 초대 코드를 기기에 남겨 두었다가, 로그인·온보딩 뒤에 한 번만 꺼낸다(GRP-R6).
export const PENDING_INVITE_STORAGE_KEY = 'booting.pending-invite';

type PendingInviteState = {
  code: string | null;
  set: (code: string) => void;
  take: () => string | null;
};

export const usePendingInviteStore = create<PendingInviteState>()(
  persist(
    (set, get) => ({
      code: null,
      set: (code) => set({ code }),
      take: () => {
        const { code } = get();
        if (code !== null) set({ code: null });
        return code;
      },
    }),
    {
      name: PENDING_INVITE_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ code: s.code }),
    },
  ),
);
