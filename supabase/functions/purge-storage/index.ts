/**
 * purge-storage: storage_deletions에 예약된 Storage 파일을 지운다(GRP-R10, R14, CHL-R12, REC-R12).
 * 배포: npx supabase functions deploy purge-storage --no-verify-jwt
 * 호출 인증: Authorization: Bearer <PURGE_STORAGE_SECRET> (Edge Function 시크릿 PURGE_STORAGE_SECRET).
 * DB·Storage는 Edge 기본 환경 변수 SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY로 만든 service 클라이언트로 쓴다.
 * 배포 순서: 마이그레이션 20261123000809(record_media_referenced)를 먼저 적용한 뒤 배포한다(#327).
 * 로그에는 고정 문구만 남긴다(경로·비밀 값 금지).
 */
// eslint-disable-next-line import/no-unresolved -- Deno의 jsr: 지정자는 Node 해석기가 찾지 못한다(배포 때 Deno가 받음)
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { fetchPendingRows, handlePurge, type StorageLike } from '../_shared/index.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});

const storage: StorageLike = {
  async list(bucket, prefix, opts) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, opts);
    if (error) throw new Error('storage_list_failed');
    return (data ?? []).map((o: { name: string; id: string | null }) => ({ name: o.name, id: o.id }));
  },
  async remove(bucket, paths) {
    const { error } = await supabase.storage.from(bucket).remove(paths);
    if (error) throw new Error('storage_remove_failed');
  },
};

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  try {
    const result = await handlePurge(req.headers.get('Authorization'), Deno.env.get('PURGE_STORAGE_SECRET') ?? '', {
      storage,
      // 시도가 적은 행부터(GRP-R14). 고르는 규칙은 _shared/purge-storage.ts에서 Jest로 검증한다.
      fetchPending: (limit) => fetchPendingRows(supabase.from('storage_deletions'), limit),
      async markDone(id) {
        const { error } = await supabase
          .from('storage_deletions')
          .update({ done_at: new Date().toISOString(), last_error: null })
          .eq('id', id);
        if (error) throw new Error('mark_done_failed');
      },
      async markStarted(id) {
        // 처리 전에 attempts를 올린다. 호출은 cron 간격으로 한 번에 하나라 읽고 올리는 경합은 무시한다.
        const { data, error: readError } = await supabase
          .from('storage_deletions')
          .select('attempts')
          .eq('id', id)
          .maybeSingle();
        // 읽기 오류를 무시하면 attempts가 1로 되돌아가 재시도 상한(MAX_ATTEMPTS)이 무력해진다
        if (readError) throw new Error('read_attempts_failed');
        const { error } = await supabase
          .from('storage_deletions')
          .update({ attempts: (data?.attempts ?? 0) + 1 })
          .eq('id', id);
        if (error) throw new Error('mark_started_failed');
      },
      async isReferenced(_bucket, path) {
        // 지우기 직전 다시 확인(#327). 오류면 지우지 않도록 던진다.
        const { data, error } = await supabase.rpc('record_media_referenced', { p_path: path });
        if (error || typeof data !== 'boolean') throw new Error('referenced_check_failed');
        return data;
      },
      async markFailed(id, message) {
        const { error } = await supabase.from('storage_deletions').update({ last_error: message }).eq('id', id);
        if (error) throw new Error('mark_failed_failed');
      },
    });
    if (result.status === 401) return new Response(null, { status: 401 });
    return Response.json(result.body);
  } catch {
    console.error('purge-storage: failed');
    return new Response(null, { status: 500 });
  }
});
