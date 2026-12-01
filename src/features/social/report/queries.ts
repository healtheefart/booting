import type { SupabaseClient } from '@supabase/supabase-js';

import type { ReportInput, ReportTarget } from './report-schema';

// 신고 쓰기(SOC-R5). 누가 무엇을 신고할 수 있는지, 숨김은 DB(report_content, RLS is_hidden_for_me)가 판정한다.
export async function reportContent(
  client: SupabaseClient,
  target: { type: ReportTarget; id: string },
  input: ReportInput,
): Promise<void> {
  const { error } = await client.rpc('report_content', {
    p_target_type: target.type,
    p_target_id: target.id,
    p_reason: input.reason,
    p_detail: input.detail,
  });
  if (error) throw error;
}
