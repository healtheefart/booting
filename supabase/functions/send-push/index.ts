// send-push Edge Function(Deno). 판단은 모두 `_shared/run.ts`의 runSendPush에 있고, 여기서는 DB·Expo 연결만 넘긴다.
// 배포: `npx supabase functions deploy send-push --no-verify-jwt`. 인증은 `Authorization: Bearer {SEND_PUSH_SECRET}`.
// 호출: push_outbox INSERT 직후 kick_send_push(pg_net)와 pg_cron 1분 작업(CHAT-R8, R11, REC-R17).
// service_role 키는 Edge Function 환경 변수(SUPABASE_SERVICE_ROLE_KEY)에만 있다(core-beliefs 9).
// eslint-disable-next-line import/no-unresolved -- Deno의 jsr: 지정자는 Node 해석기가 찾지 못한다(배포 때 Deno가 받음)
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { runSendPush, type ClaimRow, type ExpoMessage, type PostResult } from '../_shared/index.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function postToExpo(messages: ExpoMessage[]): Promise<PostResult> {
  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages),
    });
    if (!res.ok) return { ok: false, status: res.status, tickets: [] };
    const json = (await res.json()) as { data?: unknown };
    return { ok: true, status: res.status, tickets: Array.isArray(json.data) ? json.data : [] };
  } catch {
    return { ok: false, status: 0, tickets: [] };
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });

  const result = await runSendPush(req.headers.get('Authorization'), {
    secret: Deno.env.get('SEND_PUSH_SECRET') ?? '',
    async claim() {
      const { data, error } = await supabase.rpc('claim_push_batch');
      if (error) throw new Error(`claim_push_batch ${error.code ?? 'error'}`);
      return (data ?? []) as ClaimRow[];
    },
    async tokensFor(userIds) {
      const { data, error } = await supabase.from('push_tokens').select('token, user_id').in('user_id', userIds);
      if (error) throw new Error(`push_tokens select ${error.code ?? 'error'}`);
      return data ?? [];
    },
    post: postToExpo,
    async deleteTokens(tokens) {
      const { error } = await supabase.from('push_tokens').delete().in('token', tokens);
      if (error) console.warn(`push_tokens delete ${error.code ?? 'error'}`);
    },
    async unclaim(ids) {
      const { error } = await supabase.rpc('unclaim_push', { p_ids: ids });
      if (error) console.warn(`unclaim_push ${error.code ?? 'error'}`);
    },
    async retryDevices(ids, tokens) {
      const { error } = await supabase.rpc('retry_push_devices', { p_ids: ids, p_tokens: tokens });
      if (error) console.warn(`retry_push_devices ${error.code ?? 'error'}`);
    },
    log: (line) => console.log(line),
  }).catch((e: unknown) => {
    // 오류 메시지에 행 내용이 섞이지 않게 고정 문구만 남긴다
    console.error(`send-push failed: ${e instanceof Error ? e.message.slice(0, 80) : 'unknown'}`);
    return null;
  });

  if (!result) return new Response(JSON.stringify({ error: 'failed' }), { status: 500 });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json' },
  });
});
