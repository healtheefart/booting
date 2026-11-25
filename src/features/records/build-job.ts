import type { UploadJob } from '@/src/lib/upload-queue';
import { clampDurationMs } from './capture-logic';

// 입력 폼 저장 때 만드는 대기열 작업(REC-R6). 썸네일은 대기열이 올리기 직전에 기기에서 만든다.
export function buildUploadJob(input: {
  id: string;
  userId: string;
  challengeId: string;
  groupId: string;
  videoUri: string;
  values: Record<string, unknown>;
  capturedAt: Date;
  durationMs: number;
}): UploadJob {
  return {
    id: input.id,
    userId: input.userId,
    challengeId: input.challengeId,
    groupId: input.groupId,
    videoUri: input.videoUri,
    thumbUri: null,
    values: input.values,
    capturedAt: input.capturedAt.toISOString(),
    durationMs: clampDurationMs(input.durationMs),
    attempts: 0,
    state: 'pending',
  };
}
