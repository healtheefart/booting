import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { getSupabase } from '@/src/lib/supabase';

import { blockChangedFilter, blockUser, fetchMyBlocks, unblockUser } from './queries';
import { blockKeys } from './queryKeys';

// 차단 연결부(SOC-R6). 읽기·쓰기는 queries.ts, 키는 queryKeys.ts.

export const useMyBlocks = (enabled = true) =>
  useQuery({ queryKey: blockKeys.mine, queryFn: () => fetchMyBlocks(getSupabase()), enabled });

/** 내가 차단한 사용자 id 묶음(Realtime 이벤트 접기용). 목록을 아직 못 읽었으면 빈 묶음 */
export function useBlockedIds(): ReadonlySet<string> {
  const data = useMyBlocks().data;
  return useMemo(() => new Set((data ?? []).map((b) => b.userId)), [data]);
}

type Options = {
  /** 다시 읽지 않을 쿼리 키 접두어(부르는 쪽이 onChanged로 직접 고친다) */
  keep?: readonly (readonly unknown[])[];
  /** 성공 직후(다시 읽기 전) 부른다 */
  onChanged?: (userId: string, blocked: boolean) => void;
};

function useBlockChange(blocked: boolean, { keep = [], onChanged }: Options) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => (blocked ? blockUser : unblockUser)(getSupabase(), userId),
    onSuccess: (_d, userId) => {
      onChanged?.(userId, blocked);
      return qc.invalidateQueries({ predicate: blockChangedFilter(keep) });
    },
  });
}

export const useBlockUser = (o: Options = {}) => useBlockChange(true, o);
export const useUnblockUser = (o: Options = {}) => useBlockChange(false, o);
