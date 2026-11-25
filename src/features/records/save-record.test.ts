import type { UploadJob } from '@/src/lib/upload-queue';
import { cleanValues, saveRecord } from './save-record';

describe('cleanValues', () => {
  it('REC-R5: 비워 둔 선택 항목(undefined·null)은 값에서 뺀다', () => {
    expect(cleanValues({ a: 1, b: undefined, c: null, d: '', e: false, f: 0 })).toEqual({
      a: 1,
      d: '',
      e: false,
      f: 0,
    });
  });
});

describe('saveRecord', () => {
  const input = {
    id: 'rec-1',
    userId: 'u1',
    clipUri: 'file:///cache/clip.mp4',
    durationMs: 3300,
    capturedAt: new Date('2026-11-25T01:00:00.000Z'),
    challengeId: 'c1',
    groupId: 'g1',
    values: { amount: 3000, memo: undefined },
  };

  it('REC-R6: 영상을 앱 문서 폴더로 옮기고, 입력값·촬영 시각과 함께 대기열에 넣는다', async () => {
    const move = jest.fn(async (_uri: string, _id: string) => 'file:///docs/upload-queue/rec-1.mp4');
    const enqueue = jest.fn(async (_job: UploadJob) => undefined);
    await saveRecord({ move, enqueue }, input);
    expect(move).toHaveBeenCalledWith('file:///cache/clip.mp4', 'rec-1');
    expect(enqueue).toHaveBeenCalledWith({
      id: 'rec-1',
      userId: 'u1',
      challengeId: 'c1',
      groupId: 'g1',
      videoUri: 'file:///docs/upload-queue/rec-1.mp4',
      thumbUri: null,
      values: { amount: 3000 },
      capturedAt: '2026-11-25T01:00:00.000Z',
      durationMs: 3300,
      attempts: 0,
      state: 'pending',
    });
  });

  it('REC-R6: 영상을 옮기지 못하면 대기열에 넣지 않고 오류를 던진다', async () => {
    const move = jest.fn(async () => {
      throw new Error('disk full');
    });
    const enqueue = jest.fn(async () => undefined);
    await expect(saveRecord({ move, enqueue }, input)).rejects.toThrow('disk full');
    expect(enqueue).not.toHaveBeenCalled();
  });
});
