import { useMutation, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { deleteRecord, deleteRecordOptions } from './delete-record';

/** 내 기록 삭제(REC-R12). 변수는 `{ recordId, challengeId }`. */
export function useDeleteRecord() {
  const qc = useQueryClient();
  return useMutation(deleteRecordOptions(qc, (id) => deleteRecord(getSupabase(), id)));
}
