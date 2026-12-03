import type { UploadJob } from '@/src/lib/upload-queue';
import { cleanValues, saveRecord } from './save-record';
import { createRecordUploader } from './uploader';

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
      memo: null,
      attempts: 0,
      state: 'pending',
    });
  });

  it('REC-R18: 메모는 trim 뒤 비면 null, 대기열 job에 memo가 남고 업로드 upsert에 실림', async () => {
    const jobs: UploadJob[] = [];
    const deps = {
      move: jest.fn(async (_uri: string, id: string) => `file:///docs/upload-queue/${id}.mp4`),
      enqueue: jest.fn(async (job: UploadJob) => {
        jobs.push(job);
      }),
    };
    await saveRecord(deps, { ...input, id: 'm1', memo: '  오늘도 했다  ' });
    await saveRecord(deps, { ...input, id: 'm2', memo: ' \n\t ' });
    await saveRecord(deps, { ...input, id: 'm3' });
    expect(jobs.map((j) => j.memo)).toEqual(['오늘도 했다', null, null]);

    const upsert = jest.fn(async (..._a: unknown[]) => ({ error: null, status: 201 }));
    const client = { storage: { from: jest.fn() }, from: jest.fn(() => ({ upsert })) };
    const uploader = createRecordUploader(client as never, { readBytes: jest.fn(), makeThumbnail: jest.fn() });
    await uploader.insertRecord(jobs[0]!);
    expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'm1', memo: '오늘도 했다' }), {
      onConflict: 'id',
      ignoreDuplicates: true,
    });
    // 메모가 없으면 memo 칼럼을 보내지 않는다(DB 기본값 null).
    await uploader.insertRecord(jobs[1]!);
    expect(upsert.mock.calls[1]![0]).not.toHaveProperty('memo');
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
