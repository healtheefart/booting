import type { SupabaseClient } from '@supabase/supabase-js';
import { recordThumbPath, recordVideoPath, type UploadJob, type Uploader } from '@/src/lib/upload-queue';
import { postgrestError, storageError } from './upload-error';

// 업로드 순서의 서버 쪽 두 걸음(REC-R6, 05-records 설계 "흐름" 5):
// Storage 일반 업로드(같은 경로는 덮어씀) → records INSERT(on conflict (id) do nothing).
// 오류는 upload-error.ts가 classifyError가 읽는 모양으로 바꿔 던진다.

const BUCKET = 'records';

export type UploaderIO = {
  readBytes(uri: string): Promise<ArrayBuffer>;
  makeThumbnail(videoUri: string): Promise<string>;
};

export function createRecordUploader(client: SupabaseClient, io: UploaderIO): Uploader {
  return {
    async uploadFile(path, uri) {
      const bytes = await io.readBytes(uri);
      const contentType = path.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg';
      const { error } = await client.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: true });
      if (error) throw storageError(error);
    },

    async insertRecord(job: UploadJob) {
      // user_id는 DB 기본값(auth.uid())이 채운다. day_key·created_at은 트리거가 계산한다.
      const { error, status } = await client.from('records').upsert(
        {
          id: job.id,
          challenge_id: job.challengeId,
          video_path: recordVideoPath(job),
          thumb_path: recordThumbPath(job),
          duration_ms: job.durationMs,
          captured_at: job.capturedAt,
          values: job.values,
        },
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (error) throw postgrestError(error, status);
    },

    makeThumbnail: (uri) => io.makeThumbnail(uri),
  };
}
