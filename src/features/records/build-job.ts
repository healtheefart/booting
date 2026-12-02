import type { UploadJob } from '@/src/lib/upload-queue';
import { clampDurationMs } from './capture-logic';

/** 영상 위 메모 최대 글자 수(REC-R18). DB check(records_memo_check)와 같은 값이다. */
export const RECORD_MEMO_MAX_LENGTH = 40;

/** 메모 앞뒤 공백을 지우고, 비면 null(REC-R18). 길이 제한은 입력 창과 DB가 맡는다. */
export function normalizeRecordMemo(memo: string | null | undefined): string | null {
  const trimmed = (memo ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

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
  memo?: string | null;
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
    memo: normalizeRecordMemo(input.memo),
    attempts: 0,
    state: 'pending',
  };
}
