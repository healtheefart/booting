import { useSyncExternalStore } from 'react';
import { getSupabase } from '@/src/lib/supabase';
import { createSessionController } from './session';

// 앱 전체에서 세션 컨트롤러 하나를 쓴다. 로직은 session.ts(테스트됨), 여기는 React 연결만 한다.
let controller: ReturnType<typeof createSessionController> | null = null;

function getController() {
  if (!controller) {
    controller = createSessionController(getSupabase().auth);
    void controller.start();
  }
  return controller;
}

export function useSession() {
  const c = getController();
  const state = useSyncExternalStore(c.subscribe, c.getSnapshot, c.getSnapshot);
  return { ...state, retry: () => void c.start() };
}
