import { Directory, File, Paths } from 'expo-file-system';
import { z } from 'zod';
import type { JobStorage, UploadJob } from '@/src/lib/upload-queue';

// 대기열 작업을 기기 파일에 둔다(REC-R6, ADR-0009). 앱 문서 폴더라서 시스템이 지우지 않고 재부팅 뒤에도 남는다.
//   {document}/upload-queue/jobs.json   작업 목록(JSON)
//   {document}/upload-queue/{id}.mp4    찍은 영상(.jpg 썸네일은 올리기 직전에 만든다)
// 저장은 임시 파일에 쓴 뒤 바꿔 끼워서, 쓰다 멈춰도 이전 목록이 남는다.

export const QUEUE_DIR_URI = new Directory(Paths.document, 'upload-queue').uri.replace(/\/$/, '');
const JOBS_FILE = 'jobs.json';
const TMP_FILE = 'jobs.json.tmp';
const CORRUPT_FILE = 'jobs.corrupt.json';

/** vision-camera는 `file://` 없는 경로를 줄 수 있다. expo 쪽은 uri로 통일한다. */
export const toFileUri = (pathOrUri: string): string =>
  pathOrUri.startsWith('file://') ? pathOrUri : `file://${pathOrUri}`;

const jobSchema = z.object({
  id: z.string(),
  // userId가 없는 예전 모양의 작업은 여기서 버려지고 영상은 고아 정리로 지워진다. 출시 전이라 기존 데이터가 없어서 그렇게 둔다.
  userId: z.string(),
  challengeId: z.string(),
  groupId: z.string(),
  videoUri: z.string(),
  thumbUri: z.string().nullable(),
  values: z.record(z.string(), z.unknown()),
  capturedAt: z.string(),
  durationMs: z.number(),
  // 메모(REC-R18)가 생기기 전에 저장된 작업에는 키가 없다. 거부하지 않고 그대로 살린다.
  memo: z.string().nullable().optional(),
  attempts: z.number(),
  state: z.enum(['pending', 'uploading', 'stalled', 'rejected']),
  rejectCode: z.string().optional(),
  nextAttemptAt: z.number().optional(),
});

// jobs.json에는 대기열 폴더 안의 파일 이름만 저장한다. iOS는 앱 업데이트 때 컨테이너 경로(UUID)가 바뀔 수 있어서,
// 절대 경로를 저장하면 다음 실행에서 파일을 못 찾는다. 불러올 때 현재 폴더 기준으로 다시 만든다.
const QUEUE_SEGMENT = '/upload-queue/';

/** 대기열 폴더 안의 파일이면 이름만, 아니면 그대로 */
function toStoredName(uri: string): string {
  const i = uri.lastIndexOf(QUEUE_SEGMENT);
  const name = i >= 0 ? uri.slice(i + QUEUE_SEGMENT.length) : uri;
  return name.includes('/') ? uri : name;
}

/** 이름(또는 이전 컨테이너의 절대 경로)을 현재 대기열 폴더 경로로 */
function toLocalUri(stored: string): string {
  const name = toStoredName(stored);
  return name.includes('/') ? stored : `${QUEUE_DIR_URI}/${name}`;
}

// 이번 실행에서 옮겨 온 영상. 아직 대기열(jobs.json)에 안 들어갔어도 고아로 지우지 않는다.
const protectedNames = new Set<string>();

function removeOrphanFiles(dir: Directory, jobs: UploadJob[]): void {
  const kept = new Set<string>();
  for (const j of jobs) {
    kept.add(toStoredName(j.videoUri));
    if (j.thumbUri !== null) kept.add(toStoredName(j.thumbUri));
  }
  let entries: (Directory | File)[];
  try {
    entries = dir.list();
  } catch {
    // 정리는 부가 작업이다. 목록을 못 읽어도 대기열 불러오기는 막지 않고 다음 실행 때 다시 정리한다.
    return;
  }
  for (const entry of entries) {
    if (!(entry instanceof File)) continue;
    const name = entry.name;
    if (!/\.(mp4|jpg)$/.test(name) || kept.has(name) || protectedNames.has(name)) continue;
    try {
      entry.delete();
    } catch {
      // 지우지 못한 파일은 다음 실행 때 다시 정리한다.
    }
  }
}

function ensureDir(): Directory {
  const dir = new Directory(QUEUE_DIR_URI);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function createFileJobStorage(): JobStorage {
  return {
    async load() {
      const dir = new Directory(QUEUE_DIR_URI);
      if (!dir.exists) return [];
      const file = new File(dir, JOBS_FILE);
      const jobs: UploadJob[] = [];
      if (file.exists) {
        let raw: unknown;
        try {
          raw = JSON.parse(await file.text());
        } catch {
          raw = null;
        }
        if (!Array.isArray(raw)) {
          // 읽을 수 없는 목록은 지우지 않고 따로 보관한다(사람이 살펴볼 수 있게). 영상 파일도 그대로 둔다.
          await file.move(new File(dir, CORRUPT_FILE), { overwrite: true }).catch(() => undefined);
          return [];
        }
        for (const item of raw) {
          const parsed = jobSchema.safeParse(item);
          if (!parsed.success) continue;
          const j = parsed.data;
          jobs.push({
            ...j,
            videoUri: toLocalUri(j.videoUri),
            thumbUri: j.thumbUri === null ? null : toLocalUri(j.thumbUri),
          });
        }
      }
      // 영상을 옮긴 뒤 목록에 넣기 전에 앱이 죽으면 남는 파일을 정리한다.
      removeOrphanFiles(dir, jobs);
      return jobs;
    },

    async save(jobs) {
      const dir = ensureDir();
      const tmp = new File(dir, TMP_FILE);
      const stored = jobs.map((j) => ({
        ...j,
        videoUri: toStoredName(j.videoUri),
        thumbUri: j.thumbUri === null ? null : toStoredName(j.thumbUri),
      }));
      try {
        await tmp.write(JSON.stringify(stored));
        await tmp.move(new File(dir, JOBS_FILE), { overwrite: true });
      } catch (e) {
        if (tmp.exists) tmp.delete();
        throw e;
      }
    },
  };
}

/** 찍은 영상을 앱 문서 폴더(대기열 폴더)로 옮기고 새 uri를 돌려준다(REC-R6 흐름 4). */
export async function moveVideoIntoQueue(videoPathOrUri: string, id: string): Promise<string> {
  const dir = ensureDir();
  protectedNames.add(`${id}.mp4`);
  protectedNames.add(`${id}.jpg`);
  const dest = new File(dir, `${id}.mp4`);
  await new File(toFileUri(videoPathOrUri)).move(dest, { overwrite: true });
  return `${QUEUE_DIR_URI}/${id}.mp4`;
}
