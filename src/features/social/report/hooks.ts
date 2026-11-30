import { useMutation, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { hideReportedInCache } from './hide-in-cache';
import { reportContent } from './queries';
import type { ReportInput, ReportTarget } from './report-schema';

// 신고 연결부(SOC-R5). 성공하면 다시 읽지 않고 내 캐시에서 대상을 바로 뺀다(서버도 계속 숨긴다).
// 뮤테이션이 무효화하는 키: 없음(hideReportedInCache가 캐시를 직접 고친다).
export function useReportContent(target: { type: ReportTarget; id: string }) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ReportInput) => reportContent(getSupabase(), target, input),
    onSuccess: () => hideReportedInCache(qc, target),
  });
}
