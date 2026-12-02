import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyError, recordThumbPath, recordVideoPath, type UploadJob, type Uploader } from '@/src/lib/upload-queue';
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
  // INSERT 응답만 잃은 뒤 재시도하면 이미 저장된 기록의 파일 덮어쓰기가 거부된다(records_objects_update의
  // record_media_saved 조건). 기록이 이미 있으면 그 기록은 성공으로 본다(파일 이름의 uuid가 기록 id).
  const recordExists = async (path: string): Promise<boolean> => {
    const id = path.split('/')[2]?.replace(/\.(mp4|jpg)$/, '');
    if (!id) return false;
    const { data, error } = await client.from('records').select('id').eq('id', id).maybeSingle();
    return !error && data !== null;
  };

  return {
    async uploadFile(path, uri) {
      const bytes = await io.readBytes(uri);
      const contentType = path.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg';
      const { error } = await client.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: true });
      if (!error) return;
      const failure = storageError(error);
      if (classifyError(failure).kind === 'permanent' && (await recordExists(path))) return;
      throw failure;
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
          // 메모가 없으면(옛 작업 포함) 칼럼을 보내지 않고 DB 기본값 null을 쓴다(REC-R18).
          ...(job.memo ? { memo: job.memo } : {}),
        },
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (error) throw postgrestError(error, status);
    },

    makeThumbnail: (uri) => io.makeThumbnail(uri),
  };
}
