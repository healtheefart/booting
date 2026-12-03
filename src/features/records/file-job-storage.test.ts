import type { UploadJob } from '@/src/lib/upload-queue';
import { dirs, failures, files, resetFakeFs } from './file-system.test-utils';
import { QUEUE_DIR_URI, createFileJobStorage, moveVideoIntoQueue } from './file-job-storage';
import { createRecordUploader } from './uploader';

jest.mock('expo-file-system', () => jest.requireActual('./file-system.test-utils').fakeModule);

const JOBS_URI = `${QUEUE_DIR_URI}/jobs.json`;

const job = (id: string, over: Partial<UploadJob> = {}): UploadJob => ({
  id,
  userId: 'u1',
  challengeId: 'c1',
  groupId: 'g1',
  videoUri: `${QUEUE_DIR_URI}/${id}.mp4`,
  thumbUri: null,
  values: { amount: 3000, memo: '커피' },
  capturedAt: '2026-11-25T01:00:00.000Z',
  durationMs: 3000,
  attempts: 2,
  state: 'pending',
  ...over,
});

beforeEach(() => resetFakeFs());

describe('createFileJobStorage', () => {
  it('REC-R6: 저장한 작업을 앱 문서 폴더의 JSON에서 그대로 불러온다', async () => {
    const storage = createFileJobStorage();
    const jobs = [job('a'), job('b', { state: 'rejected', rejectCode: 'record_limit_reached', nextAttemptAt: 99 })];
    await storage.save(jobs);
    expect(files.has(JOBS_URI)).toBe(true);
    expect(JOBS_URI.startsWith('file:///docs/')).toBe(true);
    await expect(createFileJobStorage().load()).resolves.toEqual(jobs);
  });

  it('REC-R6: 저장 폴더가 없으면 만든다', async () => {
    await createFileJobStorage().save([job('a')]);
    expect(dirs.has(QUEUE_DIR_URI)).toBe(true);
  });

  it('REC-R6: 저장된 것이 없으면 빈 목록', async () => {
    await expect(createFileJobStorage().load()).resolves.toEqual([]);
  });

  it('REC-R6: 저장은 임시 파일에 쓴 뒤 바꿔 끼워, 쓰다 멈춰도 이전 목록이 남는다', async () => {
    const storage = createFileJobStorage();
    await storage.save([job('a')]);
    failures.write = true;
    await expect(storage.save([job('a'), job('b')])).rejects.toThrow('disk full');
    failures.write = false;
    await expect(storage.load()).resolves.toEqual([job('a')]);
    expect([...files.keys()].filter((k) => k.endsWith('.tmp'))).toEqual([]);
  });

  it('REC-R6: 읽을 수 없는 파일은 지우지 않고 따로 보관한 뒤 빈 목록으로 시작한다', async () => {
    dirs.add(QUEUE_DIR_URI);
    files.set(JOBS_URI, '{not json');
    await expect(createFileJobStorage().load()).resolves.toEqual([]);
    expect(files.get(`${QUEUE_DIR_URI}/jobs.corrupt.json`)).toBe('{not json');
    expect(files.has(JOBS_URI)).toBe(false);
  });

  it('REC-R6: 모양이 틀린 작업은 건너뛰고 나머지는 살린다', async () => {
    dirs.add(QUEUE_DIR_URI);
    files.set(JOBS_URI, JSON.stringify([job('a'), { id: 'broken' }, 7, job('c')]));
    const loaded = await createFileJobStorage().load();
    expect(loaded.map((j) => j.id)).toEqual(['a', 'c']);
  });

  it('REC-R6: memo 없는 옛 job도 그대로 올라감', async () => {
    dirs.add(QUEUE_DIR_URI);
    // 메모가 생기기 전에 디스크에 저장된 작업(memo 키 없음)과 새 작업(memo 있음·null)
    files.set(JOBS_URI, JSON.stringify([job('old'), job('new', { memo: '오늘도 했다' }), job('none', { memo: null })]));
    const loaded = await createFileJobStorage().load();
    expect(loaded.map((j) => [j.id, j.memo])).toEqual([
      ['old', undefined],
      ['new', '오늘도 했다'],
      ['none', null],
    ]);
    // 다시 저장했다 불러와도 메모가 남는다(앱을 다시 켜도 메모를 잃지 않게).
    await createFileJobStorage().save(loaded);
    expect((await createFileJobStorage().load()).map((j) => j.memo)).toEqual([undefined, '오늘도 했다', null]);

    const upsert = jest.fn(async (..._a: unknown[]) => ({ error: null, status: 201 }));
    const client = { storage: { from: jest.fn() }, from: jest.fn(() => ({ upsert })) };
    const uploader = createRecordUploader(client as never, { readBytes: jest.fn(), makeThumbnail: jest.fn() });
    await uploader.insertRecord(loaded[0]!);
    expect(upsert).toHaveBeenCalledWith(
      {
        id: 'old',
        challenge_id: 'c1',
        video_path: 'g1/c1/old.mp4',
        thumb_path: 'g1/c1/old.jpg',
        duration_ms: 3000,
        captured_at: '2026-11-25T01:00:00.000Z',
        values: { amount: 3000, memo: '커피' },
      },
      { onConflict: 'id', ignoreDuplicates: true },
    );
  });

  it('REC-R6: 목록이 배열이 아니면 빈 목록으로 보고 따로 보관한다', async () => {
    dirs.add(QUEUE_DIR_URI);
    files.set(JOBS_URI, '{"a":1}');
    await expect(createFileJobStorage().load()).resolves.toEqual([]);
    expect(files.has(`${QUEUE_DIR_URI}/jobs.corrupt.json`)).toBe(true);
  });

  it('REC-R6: 따로 보관하다 실패해도 불러오기는 빈 목록으로 끝난다', async () => {
    dirs.add(QUEUE_DIR_URI);
    files.set(JOBS_URI, '{not json');
    failures.move = true;
    await expect(createFileJobStorage().load()).resolves.toEqual([]);
  });
});

describe('경로 저장과 정리', () => {
  it('REC-R6: jobs.json에는 파일 이름만 저장한다(앱 컨테이너 경로가 바뀌어도 깨지지 않게)', async () => {
    await createFileJobStorage().save([job('a', { thumbUri: `${QUEUE_DIR_URI}/a.jpg` })]);
    const raw = files.get(JOBS_URI) as string;
    expect(raw).not.toContain('file://');
    expect(JSON.parse(raw)[0]).toMatchObject({ videoUri: 'a.mp4', thumbUri: 'a.jpg' });
  });

  it('REC-R6: 이전 컨테이너의 절대 경로가 남아 있어도 불러올 때 현재 폴더 기준으로 다시 만든다', async () => {
    dirs.add(QUEUE_DIR_URI);
    const old = 'file:///var/mobile/Containers/Data/Application/OLD-UUID/Documents/upload-queue';
    files.set(JOBS_URI, JSON.stringify([{ ...job('a'), videoUri: `${old}/a.mp4`, thumbUri: `${old}/a.jpg` }]));
    files.set(`${QUEUE_DIR_URI}/a.mp4`, 'V');
    const [loaded] = await createFileJobStorage().load();
    expect(loaded?.videoUri).toBe(`${QUEUE_DIR_URI}/a.mp4`);
    expect(loaded?.thumbUri).toBe(`${QUEUE_DIR_URI}/a.jpg`);
  });

  it('REC-R6: 이름만 저장된 작업은 현재 폴더 경로로 불러온다', async () => {
    await createFileJobStorage().save([job('a')]);
    const [loaded] = await createFileJobStorage().load();
    expect(loaded?.videoUri).toBe(`${QUEUE_DIR_URI}/a.mp4`);
    expect(loaded?.thumbUri).toBeNull();
  });

  it('REC-R6: 불러올 때 작업에 없는 영상·썸네일 파일(고아)을 지우고, 목록 파일과 작업 파일은 남긴다', async () => {
    dirs.add(QUEUE_DIR_URI);
    files.set(JOBS_URI, JSON.stringify([{ ...job('a'), videoUri: 'a.mp4' }]));
    files.set(`${QUEUE_DIR_URI}/a.mp4`, 'V');
    files.set(`${QUEUE_DIR_URI}/orphan.mp4`, 'X');
    files.set(`${QUEUE_DIR_URI}/orphan.jpg`, 'X');
    files.set(`${QUEUE_DIR_URI}/jobs.corrupt.json`, '{}');
    files.set(`${QUEUE_DIR_URI}/notmp4`, 'keep');
    await createFileJobStorage().load();
    expect(files.has(`${QUEUE_DIR_URI}/notmp4`)).toBe(true);
    expect(files.has(`${QUEUE_DIR_URI}/orphan.mp4`)).toBe(false);
    expect(files.has(`${QUEUE_DIR_URI}/orphan.jpg`)).toBe(false);
    expect(files.has(`${QUEUE_DIR_URI}/a.mp4`)).toBe(true);
    expect(files.has(JOBS_URI)).toBe(true);
    expect(files.has(`${QUEUE_DIR_URI}/jobs.corrupt.json`)).toBe(true);
  });

  it('REC-R6: 목록 파일이 아직 없어도(첫 저장 전에 앱이 죽은 경우) 고아 파일은 지운다', async () => {
    dirs.add(QUEUE_DIR_URI);
    files.set(`${QUEUE_DIR_URI}/lost.mp4`, 'X');
    await expect(createFileJobStorage().load()).resolves.toEqual([]);
    expect(files.has(`${QUEUE_DIR_URI}/lost.mp4`)).toBe(false);
  });

  it('REC-R6: 이번 실행에서 방금 옮긴 영상은 아직 대기열에 안 들어갔어도 지우지 않는다', async () => {
    files.set('file:///cache/fresh.mp4', 'V');
    const uri = await moveVideoIntoQueue('file:///cache/fresh.mp4', 'fresh-id');
    await createFileJobStorage().load();
    expect(files.has(uri)).toBe(true);
  });

  it('REC-R6: 폴더 목록을 읽지 못해도(정리는 부가 작업) 대기열은 그대로 불러온다', async () => {
    await createFileJobStorage().save([job('a')]);
    failures.list = true;
    const loaded = await createFileJobStorage().load();
    expect(loaded.map((j) => j.id)).toEqual(['a']);
  });

  it('REC-R6: 파일 삭제가 실패해도 불러오기는 끝난다', async () => {
    dirs.add(QUEUE_DIR_URI);
    files.set(`${QUEUE_DIR_URI}/stuck.mp4`, 'X');
    failures.delete = true;
    await expect(createFileJobStorage().load()).resolves.toEqual([]);
  });
});

describe('moveVideoIntoQueue', () => {
  it('REC-R6: 찍은 영상을 앱 문서 폴더(대기열 폴더)로 옮기고 새 uri를 돌려준다', async () => {
    files.set('file:///cache/rec.mp4', 'VIDEO');
    const uri = await moveVideoIntoQueue('file:///cache/rec.mp4', 'id-1');
    expect(uri).toBe(`${QUEUE_DIR_URI}/id-1.mp4`);
    expect(files.get(uri)).toBe('VIDEO');
    expect(files.has('file:///cache/rec.mp4')).toBe(false);
    expect(dirs.has(QUEUE_DIR_URI)).toBe(true);
  });

  it('REC-R6: 경로(file:// 없음)로 받아도 옮긴다', async () => {
    files.set('file:///cache/rec2.mp4', 'V2');
    const uri = await moveVideoIntoQueue('/cache/rec2.mp4', 'id-2');
    expect(files.get(uri)).toBe('V2');
  });
});
