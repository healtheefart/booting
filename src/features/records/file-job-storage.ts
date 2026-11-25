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
  challengeId: z.string(),
  groupId: z.string(),
  videoUri: z.string(),
  thumbUri: z.string().nullable(),
  values: z.record(z.string(), z.unknown()),
  capturedAt: z.string(),
  durationMs: z.number(),
  attempts: z.number(),
  state: z.enum(['pending', 'uploading', 'stalled', 'rejected']),
  rejectCode: z.string().optional(),
  nextAttemptAt: z.number().optional(),
});

function ensureDir(): Directory {
  const dir = new Directory(QUEUE_DIR_URI);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function createFileJobStorage(): JobStorage {
  return {
    async load() {
      const dir = new Directory(QUEUE_DIR_URI);
      const file = new File(dir, JOBS_FILE);
      if (!dir.exists || !file.exists) return [];
      let raw: unknown;
      try {
        raw = JSON.parse(await file.text());
      } catch {
        raw = null;
      }
      if (!Array.isArray(raw)) {
        // 읽을 수 없는 목록은 지우지 않고 따로 보관한다(사람이 살펴볼 수 있게).
        await file.move(new File(dir, CORRUPT_FILE), { overwrite: true }).catch(() => undefined);
        return [];
      }
      const jobs: UploadJob[] = [];
      for (const item of raw) {
        const parsed = jobSchema.safeParse(item);
        if (parsed.success) jobs.push(parsed.data);
      }
      return jobs;
    },

    async save(jobs) {
      const dir = ensureDir();
      const tmp = new File(dir, TMP_FILE);
      try {
        await tmp.write(JSON.stringify(jobs));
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
  const dest = new File(dir, `${id}.mp4`);
  await new File(toFileUri(videoPathOrUri)).move(dest, { overwrite: true });
  return `${QUEUE_DIR_URI}/${id}.mp4`;
}
