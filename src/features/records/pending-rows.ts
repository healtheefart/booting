import type { UploadJob } from '@/src/lib/upload-queue';
import { formatWhen } from './limit-notice';
import { recordStrings } from './strings';
import { uploadStatus } from './upload-status';

// 챌린지 상세의 "아직 올라가지 않은 내 기록" 목록(REC-R6, REC-R14). 화면은 이 값을 그리기만 한다.

export type PendingJobRow = {
  id: string;
  /** "오늘 오후 2시 20분에 찍은 기록" */
  title: string;
  label: string;
  message: string | null;
  canRetry: boolean;
  canRemove: boolean;
  retryLabel: string;
  removeLabel: string;
};

/** `jobs`는 현재 사용자·이 챌린지의 대기열 작업. 먼저 찍은 것이 위에 온다. */
export function pendingJobRows(jobs: readonly UploadJob[], now: Date): PendingJobRow[] {
  const s = recordStrings.upload;
  return [...jobs]
    .sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt))
    .map((job) => {
      const title = s.capturedTitle(formatWhen(new Date(job.capturedAt), now));
      return {
        id: job.id,
        title,
        ...uploadStatus(job),
        retryLabel: s.retryLabelFor(title),
        removeLabel: s.removeLabelFor(title),
      };
    });
}
