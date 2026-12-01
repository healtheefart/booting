/**
 * delete-account: 앱 안 계정 삭제(SOC-R7, R13, ADR-0007). 판단은 `_shared/delete-account.ts`에 있다.
 * 배포: npx supabase functions deploy delete-account   (JWT 검증을 켠 채로 둔다. 로그인한 사용자만 부른다)
 * 호출: 앱 `supabase.functions.invoke('delete-account', { body: { authorizationCode } })`(Apple 사용자만 code를 보낸다).
 * 지울 사용자는 요청 JWT(auth.getUser)로만 정한다. 로그인 방식·카카오 회원번호는 auth.admin.getUserById의 identities에서 읽는다.
 * 시크릿(선택, 없으면 철회·연결 끊기만 건너뜀): APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY, APPLE_CLIENT_ID, KAKAO_ADMIN_KEY.
 * DB·Auth는 Edge 기본 환경 변수 SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY로 만든 service 클라이언트로 쓴다.
 * 로그에는 고정 문구·단계 이름·HTTP 상태·공급자 error 코드만 남긴다(토큰·code·이메일·id 금지).
 */
// eslint-disable-next-line import/no-unresolved -- Deno의 jsr: 지정자는 Node 해석기가 찾지 못한다(배포 때 Deno가 받음)
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { handleDeleteAccount, type LinkedIdentity } from '../_shared/index.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});

type IdentityRow = { provider: string; id?: string | null; identity_data?: { sub?: unknown } | null };

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  try {
    const result = await handleDeleteAccount(req.headers.get('Authorization'), await req.text(), {
      secrets: {
        appleTeamId: Deno.env.get('APPLE_TEAM_ID'),
        appleKeyId: Deno.env.get('APPLE_KEY_ID'),
        applePrivateKey: Deno.env.get('APPLE_PRIVATE_KEY'),
        appleClientId: Deno.env.get('APPLE_CLIENT_ID'),
        kakaoAdminKey: Deno.env.get('KAKAO_ADMIN_KEY'),
      },
      async userIdFromToken(jwt) {
        const { data, error } = await supabase.auth.getUser(jwt);
        return error ? null : (data.user?.id ?? null);
      },
      async identities(uid) {
        const { data, error } = await supabase.auth.admin.getUserById(uid);
        if (error) throw new Error('get_user_failed');
        return ((data.user?.identities ?? []) as IdentityRow[]).map((i): LinkedIdentity => ({
          provider: i.provider,
          // GoTrue identity의 id는 공급자의 사용자 번호(provider_id)다. 없으면 identity_data.sub
          providerUserId:
            typeof i.id === 'string' && i.id !== ''
              ? i.id
              : typeof i.identity_data?.sub === 'string'
                ? i.identity_data.sub
                : null,
        }));
      },
      async rpcDeleteData(uid) {
        const { error } = await supabase.rpc('delete_account_data', { p_user_id: uid });
        if (error) throw new Error('rpc_failed');
      },
      async deleteAuthUser(uid) {
        const { error } = await supabase.auth.admin.deleteUser(uid);
        if (!error) return { notFound: false };
        if (
          (error as { status?: number; code?: string }).status === 404 ||
          (error as { code?: string }).code === 'user_not_found'
        ) {
          return { notFound: true };
        }
        throw new Error('delete_user_failed');
      },
      fetch: (url, init) => fetch(url, init),
      now: () => Date.now(),
      log: (line) => console.log(line),
    });
    return new Response(null, { status: result.status });
  } catch {
    console.error('delete-account failed');
    return new Response(null, { status: 500 });
  }
});
