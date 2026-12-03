// 업로드 대기열 타입(REC-R6, REC-R14, ADR-0009).

export type UploadJobState = 'pending' | 'uploading' | 'stalled' | 'rejected';

export type UploadJob = {
  /** 클라이언트가 만든 기록 id(중복 저장 방지 키) */
  id: string;
  /** 이 기록을 만든 사용자. 다른 사용자로 로그인한 동안에는 올리지 않는다(AUTH-R9) */
  userId: string;
  challengeId: string;
  groupId: string;
  videoUri: string;
  thumbUri: string | null;
  values: Record<string, unknown>;
  capturedAt: string;
  durationMs: number;
  /**
   * 영상 위 메모(REC-R18). 앞뒤 공백을 지운 값이고 없으면 null.
   * 메모가 생기기 전에 디스크에 저장된 옛 작업에는 이 키가 없다(undefined, null과 같게 본다).
   */
  memo?: string | null;
  /** 온라인에서 연속으로 실패한 횟수 */
  attempts: number;
  state: UploadJobState;
  /** 영구 실패(rejected)일 때 서버 오류 코드(P0001 message) */
  rejectCode?: string;
  /** 이 시각(ms) 전에는 다시 시도하지 않는다 */
  nextAttemptAt?: number;
};

export type JobStorage = {
  load(): Promise<UploadJob[]>;
  save(jobs: UploadJob[]): Promise<void>;
};

export type Uploader = {
  /** Storage 일반 업로드. 같은 경로가 있으면 덮어쓴다. */
  uploadFile(path: string, uri: string): Promise<void>;
  /** `records` INSERT(on conflict do nothing) */
  insertRecord(job: UploadJob): Promise<void>;
  /** 기기 안에서 썸네일을 만들고 파일 uri를 돌려준다 */
  makeThumbnail(uri: string): Promise<string>;
};

export type UploadQueueDeps = {
  storage: JobStorage;
  uploader: Uploader;
  isOnline(): boolean;
  now(): number;
  random(): number;
  deleteLocal(uri: string): Promise<void>;
  /** false이면 그 작업은 건드리지 않고 그대로 둔다(예: 다른 사용자가 만든 작업, AUTH-R9). 없으면 모두 처리한다. */
  shouldProcess?(job: UploadJob): boolean;
};

export type UploadQueue = {
  enqueue(job: UploadJob): Promise<void>;
  process(): Promise<void>;
  /**
   * 멈춘(stalled) 작업을 다시 대기(pending, attempts 0)로 돌린다. 상태만 바꾸고 올리지는 않는다.
   * 바로 올리려면 호출자가 이어서 `process()`를 부른다.
   */
  retry(id: string): Promise<void>;
  /** 작업과 기기 파일을 지운다. 올리는 중(uploading)인 작업이면 오류를 던진다. */
  remove(id: string): Promise<void>;
  /**
   * 로그아웃용(AUTH-R9). 올리는 중인 작업이 끝나기를 기다린 뒤 모든 작업과 기기 파일을 지운다.
   * 기다리는 동안 새 작업은 시작하지 않고, 실패로 돌아온 작업도 다시 저장하지 않는다.
   */
  clear(): Promise<void>;
  jobs(): UploadJob[];
  /**
   * 대기(pending) 작업 가운데 가장 이른 `nextAttemptAt`(ms). 미뤄 둔 작업이 없으면 null.
   * 앱은 앞으로 와 있는 동안 이 시각에 `process()`를 부르도록 타이머를 건다.
   */
  nextWakeAt(): number | null;
  subscribe(fn: (jobs: UploadJob[]) => void): () => void;
};

export type ErrorClass = { kind: 'transient' | 'permanent'; code?: string; retryAfterMs?: number };
