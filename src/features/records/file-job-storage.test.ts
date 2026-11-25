import type { UploadJob } from '@/src/lib/upload-queue';
import { dirs, failures, files, resetFakeFs } from './fake-file-system';
import { QUEUE_DIR_URI, createFileJobStorage, moveVideoIntoQueue } from './file-job-storage';

jest.mock('expo-file-system', () => jest.requireActual('./fake-file-system').fakeModule);

const JOBS_URI = `${QUEUE_DIR_URI}/jobs.json`;

const job = (id: string, over: Partial<UploadJob> = {}): UploadJob => ({
  id,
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
