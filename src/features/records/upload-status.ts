import type { UploadJob } from '@/src/lib/upload-queue';
import { STALLED_MESSAGE, rejectMessage } from './errors';
import { recordStrings } from './strings';

// 기록 카드의 업로드 상태 표시(REC-R6, REC-R14): "올리는 중", 멈춤(다시 시도/삭제), 거부(이유와 삭제).
export type UploadStatus = {
  label: string;
  message: string | null;
  canRetry: boolean;
  canRemove: boolean;
};

export function uploadStatus(job: Pick<UploadJob, 'state' | 'rejectCode'>): UploadStatus {
  const s = recordStrings.upload;
  switch (job.state) {
    case 'stalled':
      return { label: s.stalled, message: STALLED_MESSAGE, canRetry: true, canRemove: true };
    case 'rejected':
      return { label: s.rejected, message: rejectMessage(job.rejectCode), canRetry: false, canRemove: true };
    default:
      return { label: s.uploading, message: null, canRetry: false, canRemove: false };
  }
}
