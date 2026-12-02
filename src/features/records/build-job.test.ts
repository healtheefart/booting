import { buildUploadJob } from './build-job';

describe('buildUploadJob', () => {
  it('REC-R6: 대기열 작업은 클라이언트 id와 촬영 시각을 담고 pending으로 시작한다', () => {
    const job = buildUploadJob({
      id: 'id-1',
      userId: 'u1',
      challengeId: 'c1',
      groupId: 'g1',
      videoUri: 'file:///q/id-1.mp4',
      values: { memo: '좋아요' },
      capturedAt: new Date('2026-11-25T01:00:00.000Z'),
      durationMs: 3200,
    });
    expect(job).toEqual({
      id: 'id-1',
      userId: 'u1',
      challengeId: 'c1',
      groupId: 'g1',
      videoUri: 'file:///q/id-1.mp4',
      thumbUri: null,
      values: { memo: '좋아요' },
      capturedAt: '2026-11-25T01:00:00.000Z',
      durationMs: 3200,
      memo: null,
      attempts: 0,
      state: 'pending',
    });
  });

  it('REC-R13: 길이는 DB 상한(5500ms)에 맞춘다', () => {
    const job = buildUploadJob({
      id: 'i',
      userId: 'u1',
      challengeId: 'c',
      groupId: 'g',
      videoUri: 'u',
      values: {},
      capturedAt: new Date(0),
      durationMs: 6100,
    });
    expect(job.durationMs).toBe(5500);
  });
});
