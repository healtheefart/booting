import { classifyError, type UploadJob } from '@/src/lib/upload-queue';
import { createRecordUploader } from './uploader';

const job: UploadJob = {
  id: '11111111-1111-4111-8111-111111111111',
  challengeId: '22222222-2222-4222-8222-222222222222',
  groupId: '33333333-3333-4333-8333-333333333333',
  videoUri: 'file:///docs/queue/a.mp4',
  thumbUri: 'file:///docs/queue/a.jpg',
  values: { amount: 3000 },
  capturedAt: '2026-11-25T01:00:00.000Z',
  durationMs: 3000,
  attempts: 0,
  state: 'pending',
};

function setup(over: { upload?: unknown; upsert?: unknown } = {}) {
  const upload = jest.fn(async (..._a: unknown[]) => over.upload ?? { error: null });
  const from = jest.fn((_b: string) => ({ upload }));
  const upsert = jest.fn(async (..._a: unknown[]) => over.upsert ?? { error: null, status: 201 });
  const table = jest.fn((_t: string) => ({ upsert }));
  const client = { storage: { from }, from: table };
  const io = {
    readBytes: jest.fn(async (_u: string) => new ArrayBuffer(4)),
    makeThumbnail: jest.fn(async (_u: string) => 'file:///docs/queue/a.jpg'),
  };
  const uploader = createRecordUploader(client as never, io);
  return { upload, from, upsert, table, io, uploader };
}

describe('createRecordUploader', () => {
  it('REC-R6: 영상은 records 버킷의 규칙 경로에 mp4로, 덮어쓰기를 허용해 올린다', async () => {
    const s = setup();
    await s.uploader.uploadFile('g/c/id.mp4', job.videoUri);
    expect(s.from).toHaveBeenCalledWith('records');
    expect(s.io.readBytes).toHaveBeenCalledWith(job.videoUri);
    expect(s.upload).toHaveBeenCalledWith('g/c/id.mp4', expect.any(ArrayBuffer), {
      contentType: 'video/mp4',
      upsert: true,
    });
  });

  it('REC-R6: 썸네일은 image/jpeg로 올린다', async () => {
    const s = setup();
    await s.uploader.uploadFile('g/c/id.jpg', job.thumbUri as string);
    expect(s.upload).toHaveBeenCalledWith('g/c/id.jpg', expect.any(ArrayBuffer), {
      contentType: 'image/jpeg',
      upsert: true,
    });
  });

  it('REC-R14: Storage 403은 영구 실패로 던진다', async () => {
    const s = setup({ upload: { error: { message: 'denied', status: 403 } } });
    const err = await s.uploader.uploadFile('g/c/id.mp4', job.videoUri).catch((e: unknown) => e);
    expect(classifyError(err)).toEqual({ kind: 'permanent' });
  });

  it('REC-R6: records는 같은 id면 건너뛰는(on conflict do nothing) upsert로 넣는다', async () => {
    const s = setup();
    await s.uploader.insertRecord(job);
    expect(s.table).toHaveBeenCalledWith('records');
    expect(s.upsert).toHaveBeenCalledWith(
      {
        id: job.id,
        challenge_id: job.challengeId,
        video_path: `${job.groupId}/${job.challengeId}/${job.id}.mp4`,
        thumb_path: `${job.groupId}/${job.challengeId}/${job.id}.jpg`,
        duration_ms: 3000,
        captured_at: job.capturedAt,
        values: { amount: 3000 },
      },
      { onConflict: 'id', ignoreDuplicates: true },
    );
  });

  it('REC-R14: INSERT 트리거 오류(P0001)는 코드를 담은 영구 실패', async () => {
    const s = setup({ upsert: { error: { code: 'P0001', message: 'record_limit_reached' }, status: 400 } });
    const err = await s.uploader.insertRecord(job).catch((e: unknown) => e);
    expect(classifyError(err)).toEqual({ kind: 'permanent', code: 'record_limit_reached' });
  });

  it('REC-R14: INSERT 5xx는 일시 실패', async () => {
    const s = setup({ upsert: { error: { code: '', message: 'bad gateway' }, status: 502 } });
    const err = await s.uploader.insertRecord(job).catch((e: unknown) => e);
    expect(classifyError(err).kind).toBe('transient');
  });

  it('REC-R6: 썸네일은 기기에서 만든다(서버 처리 없음)', async () => {
    const s = setup();
    await expect(s.uploader.makeThumbnail(job.videoUri)).resolves.toBe('file:///docs/queue/a.jpg');
    expect(s.io.makeThumbnail).toHaveBeenCalledWith(job.videoUri);
  });
});
