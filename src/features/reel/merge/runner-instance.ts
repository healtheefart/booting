import { getSupabase } from '@/src/lib/supabase';
import { createNativeFs, createNativeMergeDeps } from './native-deps';
import { cleanupStaleMergeDirs } from './temp';
import { createMergeRunner, type MergeRunner } from './runner';
import { useMergeJobStore } from './store';

// 앱 전체에서 쓰는 합치기 실행기 하나(합치기는 앱 전체에서 동시에 하나만). 로직은 runner.ts에 있고,
// 여기서는 실제 네이티브 어댑터(native-deps.ts)와 Supabase를 이어 붙이기만 한다.
// 지금 로그인한 사용자. 하루 영상이 내 것인지 가릴 때 쓴다(Task 9가 세션에 맞춰 설정하고, 로그아웃되면 null로 바꾼다).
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
}

/**
 * 앱 시작 때 한 번: 지난 실행에서 앱이 종료돼 남은 합치기 임시 폴더를 모두 지운다(REEL-R12).
 * 폴더가 없어도, 못 지워도 앱 시작을 막지 않는다(다음 시작 때 다시 지운다).
 */
export async function cleanupStaleOnStart(): Promise<void> {
  try {
    await cleanupStaleMergeDirs(createNativeFs());
  } catch {
    // 지우지 못한 임시 파일은 다음 앱 시작 때 정리한다
  }
}

/** 세션이 로그아웃 버튼 없이 바뀔 때(토큰 만료·취소, 다른 사용자 로그인) 쓴다. 정리가 실패해도 앱을 막지 않는다(AUTH-R9). */
export async function resetMergeJobsSafely(): Promise<void> {
  try {
    await resetMergeJobs();
  } catch {
    // 못 지운 임시 파일은 다음 앱 시작 때 정리한다(REEL-R12)
  }
}
