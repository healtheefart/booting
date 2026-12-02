import type { UploadJob } from '@/src/lib/upload-queue';
import { buildUploadJob } from './build-job';

// 입력 폼의 저장(REC-R6 흐름 4): 영상을 앱 문서 폴더로 옮기고 → 대기열(디스크)에 먼저 저장한다.
// 올리기는 대기열이 이어서 한다. 옮기기가 실패하면 대기열에 넣지 않고 던진다(폼이 다시 시도하게).

export type SaveRecordDeps = {
  move(clipUri: string, id: string): Promise<string>;
  enqueue(job: UploadJob): Promise<void>;
};

/** 비워 둔 선택 항목(undefined, null)은 값에서 뺀다. DB도 필수가 아닌 빈 값은 없는 것으로 본다. */
export function cleanValues(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined && v !== null));
}

export async function saveRecord(
  deps: SaveRecordDeps,
  input: {
    id: string;
    userId: string;
    clipUri: string;
    durationMs: number;
    capturedAt: Date;
    challengeId: string;
    groupId: string;
    values: Record<string, unknown>;
    /** 영상 위 메모(REC-R18, 선택). 앞뒤 공백을 지우고 비면 null로 저장한다. */
    memo?: string | null;
  },
): Promise<void> {
  const videoUri = await deps.move(input.clipUri, input.id);
  await deps.enqueue(
    buildUploadJob({
      id: input.id,
      userId: input.userId,
      challengeId: input.challengeId,
      groupId: input.groupId,
      videoUri,
      values: cleanValues(input.values),
      capturedAt: input.capturedAt,
      durationMs: input.durationMs,
      memo: input.memo,
    }),
  );
}
