import type { UploadJob } from '@/src/lib/upload-queue';
import { STALLED_MESSAGE, rejectMessage } from './errors';
import { uploadStatus } from './upload-status';

const job = (over: Partial<UploadJob>): UploadJob => ({
  id: 'a',
  userId: 'u1',
  challengeId: 'c',
  groupId: 'g',
  videoUri: 'v',
  thumbUri: null,
  values: {},
  capturedAt: '2026-11-25T00:00:00.000Z',
  durationMs: 3000,
  attempts: 0,
  state: 'pending',
  ...over,
});

describe('uploadStatus', () => {
  it('REC-R6: 대기 중·올리는 중은 "올리는 중"으로 보이고 버튼이 없다', () => {
    for (const state of ['pending', 'uploading'] as const) {
      expect(uploadStatus(job({ state }))).toEqual({
        label: '올리는 중',
        message: null,
        canRetry: false,
        canRemove: false,
      });
    }
  });

  it('REC-R14: 10회 실패로 멈추면 안내와 "다시 시도", "삭제"를 보여 준다', () => {
    expect(uploadStatus(job({ state: 'stalled' }))).toEqual({
      label: '올리지 못했어요',
      message: STALLED_MESSAGE,
      canRetry: true,
      canRemove: true,
    });
  });

  it('REC-R14: 서버가 거부하면 이유를 알리고 삭제만 안내한다', () => {
    expect(uploadStatus(job({ state: 'rejected', rejectCode: 'record_limit_reached' }))).toEqual({
      label: '올리지 못했어요',
      message: rejectMessage('record_limit_reached'),
      canRetry: false,
      canRemove: true,
    });
  });
});
