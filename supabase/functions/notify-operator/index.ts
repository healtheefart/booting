/**
 * notify-operator: 신고가 들어오면 운영자 앱 계정에 푸시를 보낸다(SOC-R14, 결정 #21). 메일은 쓰지 않는다.
 * 배포: npx supabase functions deploy notify-operator --no-verify-jwt
 * 호출: reports INSERT 트리거 → kick_notify_operator(pg_net, Vault notify_operator_url·notify_operator_secret), 본문 {report_id}.
 * 호출 인증: Authorization: Bearer <NOTIFY_OPERATOR_SECRET>. 받는 사람: Edge Function 시크릿 OPERATOR_USER_ID.
 * 재알림: 알림 표시(reports.notified_at)가 없는 신고는 cron retry_operator_notices가 5분마다 다시 깨운다(#194).
 * 보내기: 다른 푸시와 같이 push_outbox에 한 행을 넣는다(RPC enqueue_operator_notice가 알림 표시와 한 트랜잭션으로 넣고,
 * 이미 알린 신고면 넣지 않는다). INSERT 트리거·1분 cron이 send-push를 깨워 Expo로 보내고,
 * 기기별 토큰·실패 재시도·죽은 토큰 정리를 그대로 쓴다(ADR-0017). 판단은 `_shared/operator-notice.ts`에 있다.
 * DB는 SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY(Edge 기본 환경 변수) service 클라이언트로 쓴다.
 * 로그에는 고정 문구만 남긴다(신고 id·사유 본문·비밀 값 금지).
 */
// eslint-disable-next-line import/no-unresolved -- Deno의 jsr: 지정자는 Node 해석기가 찾지 못한다(배포 때 Deno가 받음)
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { handleNotifyOperator, type ReportSummary } from '../_shared/index.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  try {
    const result = await handleNotifyOperator(req.headers.get('Authorization'), await req.text(), {
      secret: Deno.env.get('NOTIFY_OPERATOR_SECRET') ?? '',
      operatorUserId: Deno.env.get('OPERATOR_USER_ID') ?? '',
      async fetchReport(id) {
        const { data, error } = await supabase
          .from('reports')
          .select('target_type, reason, created_at')
          .eq('id', id)
          .maybeSingle();
        if (error) throw new Error('fetch_report_failed');
        return (data as ReportSummary | null) ?? null;
      },
      async enqueue({ reportId, userId, title, body }) {
        const { data, error } = await supabase.rpc('enqueue_operator_notice', {
          p_report_id: reportId,
          p_operator_id: userId,
          p_title: title,
          p_body: body,
        });
        if (error) throw new Error('enqueue_failed');
        return data === true;
      },
      log: (line) => console.log(line),
    });
    return new Response(null, { status: result.status });
  } catch (e) {
    console.error(`notify-operator failed: ${e instanceof Error ? e.message.slice(0, 40) : 'unknown'}`);
    return new Response(null, { status: 500 });
  }
});
