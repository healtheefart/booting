import { useMutation, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/src/lib/supabase';

import { hideReportedInCache } from './hide-in-cache';
import { reportContent } from './queries';
import { reportEach, subjectTargets, type ReportSubject } from './report-each';
import type { ReportInput } from './report-schema';

// 신고 연결부(SOC-R5). 대상마다 report_content를 부르고, 성공한 대상은 다시 읽지 않고 내 캐시에서 바로 뺀다
// (서버도 계속 숨긴다). 하루 영상은 그날 클립 전부를 신고한다. 하나라도 실패하면 오류로 끝나고, 다시 시도하면
// 이미 신고한 클립은 서버가 무시한다.
// 뮤테이션이 무효화하는 키: 없음(hideReportedInCache가 캐시를 직접 고친다).
export function useReportContent(subject: ReportSubject) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ReportInput) => {
      const client = getSupabase();
      const { done, failed } = await reportEach(subjectTargets(subject), (t) => reportContent(client, t, input));
      if (done.length > 0) hideReportedInCache(qc, { type: subject.type, ids: done });
      if (failed.length > 0) throw new Error('report_partial');
    },
  });
}
