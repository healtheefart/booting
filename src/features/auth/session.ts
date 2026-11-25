import { z } from 'zod';
import { shouldClearSession } from './session-error';

// 세션 상태(AUTH-R3, R8). Supabase auth를 React 밖에서 감싸 두고, 훅은 이것을 구독만 한다.
// - 저장된 세션 읽기, 로그인·로그아웃 이벤트 반영
// - 갱신 실패가 인증 오류면 로컬 세션을 지우고, 네트워크 오류면 지우지 않고 error 상태로 둔다.

export type SessionInfo = {
  userId: string;
  /** 소셜 기본값(AUTH-R12)용. 외부 입력이라 내용은 socialDefaults가 다시 좁힌다. */
  userMetadata: unknown;
  /** 로그인 제공자(kakao, google, apple). 설정 화면에 보여 준다(AUTH-R13) */
  provider: string | null;
};

export type SessionState = { status: 'loading' | 'ready' | 'error'; session: SessionInfo | null };

const rawSessionSchema = z.object({
  user: z.object({
    id: z.string().min(1),
    user_metadata: z.unknown().optional(),
    app_metadata: z
      .object({ provider: z.string().optional().catch(undefined) })
      .optional()
      .catch(undefined),
  }),
});

function toSessionInfo(raw: unknown): SessionInfo | null {
  const parsed = rawSessionSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { user } = parsed.data;
  return { userId: user.id, userMetadata: user.user_metadata ?? {}, provider: user.app_metadata?.provider ?? null };
}

/** supabase `auth`에서 쓰는 부분 */
export type SessionAuthLike = {
  getSession(): Promise<{ data: { session: unknown }; error: unknown }>;
  onAuthStateChange(cb: (event: string, session: unknown) => void): {
    data: { subscription: { unsubscribe(): void } };
  };
  signOut(options: { scope: 'local' }): Promise<{ error: unknown }>;
};

export function createSessionController(auth: SessionAuthLike) {
  let state: SessionState = { status: 'loading', session: null };
  const listeners = new Set<() => void>();
  const set = (next: SessionState) => {
    state = next;
    listeners.forEach((fn) => fn());
  };

  // 콜백 안에서는 supabase를 다시 부르지 않고 상태만 바꾼다(auth-js 권장).
  const { data } = auth.onAuthStateChange((_event, session) => {
    set({ status: 'ready', session: toSessionInfo(session) });
  });

  return {
    getSnapshot: (): SessionState => state,
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    /** 저장된 세션을 읽는다. error 상태에서 다시 부르면 재시도한다. */
    async start(): Promise<void> {
      try {
        const { data: got, error } = await auth.getSession();
        if (error) {
          if (shouldClearSession(error)) {
            await auth.signOut({ scope: 'local' });
            set({ status: 'ready', session: null });
          } else {
            set({ status: 'error', session: null });
          }
          return;
        }
        set({ status: 'ready', session: toSessionInfo(got.session) });
      } catch {
        set({ status: 'error', session: null });
      }
    },
    dispose(): void {
      data.subscription.unsubscribe();
    },
  };
}
