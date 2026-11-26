import type { QueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';

import { recordDeletedKeys } from './invalidate';

// 내 기록 삭제(REC-R12). 영상·썸네일 파일, 채팅 활동 소식, 진행률 정리는 서버 RPC가 한다. 본인 기록만 지운다.

export async function deleteRecord(client: SupabaseClient, recordId: string): Promise<void> {
  const { error } = await client.rpc('delete_record', { p_record_id: recordId });
  if (error) throw new Error(error.message);
}

export type DeleteRecordVars = { recordId: string; challengeId: string };

/** 삭제가 끝나면 진행률·랭킹·하루 영상·내 기록·챌린지 탭·채팅 메시지를 다시 읽는다(`recordDeletedKeys`). */
export function deleteRecordOptions(qc: QueryClient, remove: (recordId: string) => Promise<void>) {
  return {
    mutationFn: ({ recordId }: DeleteRecordVars) => remove(recordId),
    onSuccess: (_d: void, v: DeleteRecordVars) =>
      Promise.all(recordDeletedKeys(v.challengeId).map((queryKey) => qc.invalidateQueries({ queryKey }))),
  };
}
