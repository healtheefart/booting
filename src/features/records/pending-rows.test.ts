import type { UploadJob } from '@/src/lib/upload-queue';
import { STALLED_MESSAGE, rejectMessage } from './errors';
import { pendingJobRows } from './pending-rows';

const NOW = new Date('2026-11-25T06:00:00Z'); // KST 15:00
const job = (over: Partial<UploadJob>): UploadJob => ({
  id: 'a',
  userId: 'u1',
  challengeId: 'c',
  groupId: 'g',
  videoUri: 'v',
  thumbUri: null,
  values: {},
  capturedAt: '2026-11-25T05:20:00.000Z', // KST 14:20
  durationMs: 3000,
  attempts: 0,
  state: 'pending',
  ...over,
});

describe('pendingJobRows', () => {
  it('REC-R6: 올리는 중인 기록은 찍은 시각과 "올리는 중"만 보이고 버튼이 없다', () => {
    expect(pendingJobRows([job({})], NOW)).toEqual([
      {
        id: 'a',
        title: '오늘 오후 2시 20분에 찍은 기록',
        label: '올리는 중',
        message: null,
        canRetry: false,
        canRemove: false,
        retryLabel: '오늘 오후 2시 20분에 찍은 기록 다시 올리기',
        removeLabel: '오늘 오후 2시 20분에 찍은 기록 삭제하기',
      },
    ]);
  });

  it('REC-R14: 멈춘 기록은 "다시 시도/삭제", 거부된 기록은 이유와 "삭제"', () => {
    const rows = pendingJobRows(
      [job({ id: 's', state: 'stalled' }), job({ id: 'r', state: 'rejected', rejectCode: 'record_too_old' })],
      NOW,
    );
    expect(rows.map((r) => [r.id, r.message, r.canRetry, r.canRemove])).toEqual([
      ['s', STALLED_MESSAGE, true, true],
      ['r', rejectMessage('record_too_old'), false, true],
    ]);
  });

  it('REC-R14: 먼저 찍은 기록이 위에 온다', () => {
    const rows = pendingJobRows(
      [job({ id: 'late', capturedAt: '2026-11-25T05:50:00.000Z' }), job({ id: 'early' })],
      NOW,
    );
    expect(rows.map((r) => r.id)).toEqual(['early', 'late']);
  });
});
