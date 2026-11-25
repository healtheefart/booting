import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import { once } from '@/src/lib/once';
import { getSupabase } from '@/src/lib/supabase';
import { createUploadQueue, type UploadJob } from '@/src/lib/upload-queue';
import { createConnectivity } from './connectivity';
import { createFileJobStorage } from './file-job-storage';
import { createJobsStore } from './jobs-store';
import { createNativeIO, deleteLocalFile } from './native-io';
import { startQueueTriggers } from './queue-triggers';
import { createRecordUploader } from './uploader';

// 앱 전체에서 쓰는 업로드 대기열 하나(REC-R6, REC-R14). 로직은 src/lib/upload-queue와 같은 폴더의 순수 모듈에 있고,
// 여기서는 기기 파일·Supabase·NetInfo·AppState를 이어 붙이기만 한다.
// 지금 로그인한 사용자. 다른 사용자가 만든 대기 작업은 올리지 않고 그대로 둔다(AUTH-R9, 다른 사람 이름으로 올라가는 것 방지).
let currentUserId: string | null = null;

export function setUploadUser(userId: string | null): void {
  currentUserId = userId;
}

const getRuntime = once(() => {
  const connectivity = createConnectivity(NetInfo);
  const queue = createUploadQueue({
    storage: createFileJobStorage(),
    uploader: createRecordUploader(getSupabase(), createNativeIO()),
    isOnline: connectivity.isOnline,
    now: Date.now,
    random: Math.random,
    deleteLocal: deleteLocalFile,
    shouldProcess: (job) => currentUserId !== null && job.userId === currentUserId,
  });
  const store = createJobsStore(queue);
  // 처리가 끝나면 목록을 다시 읽는다(오프라인 시작처럼 저장 없이 불러오기만 한 경우도 화면에 보이게).
  const process = () => queue.process().then(() => store.refresh());
  return { queue, store, connectivity, process };
});

/** "올리는 중" 표시용 목록 저장소 */
export const getUploadStore = () => getRuntime().store;

/** 폼에서 저장한 기록을 대기열에 넣고(디스크에 먼저 저장) 바로 처리를 시작한다. */
export async function enqueueRecord(job: UploadJob): Promise<void> {
  const rt = getRuntime();
  await rt.queue.enqueue(job);
  void rt.process().catch(() => undefined);
}

/** 멈춘 기록을 다시 시도한다(REC-R14). */
export async function retryJob(id: string): Promise<void> {
  const rt = getRuntime();
  await rt.queue.retry(id);
  void rt.process().catch(() => undefined);
}

/** 기록을 대기열과 기기에서 지운다(올리는 중인 것은 오류). */
export async function removeJob(id: string): Promise<void> {
  await getRuntime().queue.remove(id);
}

/** 로그아웃용(AUTH-R9): 올리는 중인 것이 끝나기를 기다린 뒤 모두 지운다. */
export async function clearUploadQueue(): Promise<void> {
  await getRuntime().queue.clear();
}

/** 앱 시작·앞으로 옴·네트워크 복구·미뤄 둔 시각에 대기열을 처리한다. 해제 함수를 돌려준다. */
export function startUploadQueue(): () => void {
  const rt = getRuntime();
  return startQueueTriggers({
    isOnline: rt.connectivity.isOnline,
    process: rt.process,
    nextWakeAt: () => rt.queue.nextWakeAt(),
    subscribeJobs: (fn) => rt.queue.subscribe(fn),
    appState: AppState,
    connectivity: rt.connectivity,
    now: Date.now,
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  });
}
