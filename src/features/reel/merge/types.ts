export type MergeIntent = 'save' | 'share' | 'ask';

export type MergeRequest =
  | { kind: 'reel'; challengeId: string; userId: string; dayKey: string; title: string; intent: MergeIntent }
  | { kind: 'day'; dayKey: string; intent: MergeIntent };

export type MergeStatus = 'downloading' | 'merging' | 'ready' | 'saving' | 'done' | 'failed' | 'canceled';

export type MergeErrorCode =
  'no_clips' | 'download_failed' | 'merge_failed' | 'no_space' | 'permission_denied' | 'unknown';

export type MergeJob = {
  id: string;
  request: MergeRequest;
  status: MergeStatus;
  progress: number;
  skipped: number;
  fileName: string;
  tempDir: string;
  outputUri: string | null;
  error: MergeErrorCode | null;
};

export type MergeEvent =
  | { type: 'download-progress'; done: number; total: number }
  | { type: 'merge-progress'; ratio: number }
  | { type: 'merged'; uri: string }
  | { type: 'saving' }
  | { type: 'finished' }
  | { type: 'failed'; error: MergeErrorCode }
  | { type: 'canceled' };
