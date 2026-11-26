import { getSupabase } from '@/src/lib/supabase';
import { createNativeMergeDeps } from './native-deps';
import { createMergeRunner, type MergeRunner } from './runner';
import { useMergeJobStore } from './store';

// 앱 전체에서 쓰는 합치기 실행기 하나(합치기는 앱 전체에서 동시에 하나만). 로직은 runner.ts에 있고,
// 여기서는 실제 네이티브 어댑터(native-deps.ts)와 Supabase를 이어 붙이기만 한다.
// 지금 로그인한 사용자. 하루 영상이 내 것인지 가릴 때 쓴다(Task 9가 세션에 맞춰 설정).
let currentUserId: string | null = null;
let runner: MergeRunner | null = null;

export function setMergeUser(userId: string | null): void {
  currentUserId = userId;
}

export function getMergeRunner(): MergeRunner {
  runner ??= createMergeRunner(createNativeMergeDeps({ client: getSupabase(), getUserId: () => currentUserId }));
  return runner;
}

/**
 * 로그아웃 정리(AUTH-R9): 진행 중·ready 합치기를 끝내고 임시 폴더를 지운 뒤 작업을 비운다.
 * 같은 폰을 쓰는 다음 사용자에게 이전 사용자의 합친 영상과 [저장][공유]가 남지 않게 한다.
 */
export async function resetMergeJobs(): Promise<void> {
  if (runner) await runner.reset();
  else useMergeJobStore.getState().set(null);
  currentUserId = null;
}
