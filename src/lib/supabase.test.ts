import {
  bindAutoRefresh,
  createSupabaseClient,
  readSupabaseEnv,
  SupabaseConfigError,
  type AppStateLike,
  type AutoRefreshLike,
} from './supabase';

const URL_OK = 'https://abcdefghijklmnop.supabase.co';
const PUBLISHABLE = 'sb_publishable_abc123';

/** 서명은 검사하지 않으므로 payload만 맞춘 가짜 JWT */
function fakeJwt(payload: Record<string, unknown>): string {
  const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.signature`;
}

const env = (url: string | undefined, key: string | undefined) => ({
  EXPO_PUBLIC_SUPABASE_URL: url,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: key,
});

describe('readSupabaseEnv', () => {
  it('SEC: URL과 publishable 키를 읽는다(앞뒤 공백, 끝 / 제거)', () => {
    expect(readSupabaseEnv(env(` ${URL_OK}/ `, ` ${PUBLISHABLE} `))).toEqual({ url: URL_OK, anonKey: PUBLISHABLE });
  });

  it('SEC: 예전 형식의 anon JWT 키도 받는다', () => {
    const anon = fakeJwt({ role: 'anon', ref: 'abcdefghijklmnop' });
    expect(readSupabaseEnv(env(URL_OK, anon)).anonKey).toBe(anon);
  });

  it.each([
    ['URL이 없음', undefined, PUBLISHABLE, 'EXPO_PUBLIC_SUPABASE_URL'],
    ['URL이 빈 값', '  ', PUBLISHABLE, 'EXPO_PUBLIC_SUPABASE_URL'],
    ['키가 없음', URL_OK, undefined, 'EXPO_PUBLIC_SUPABASE_ANON_KEY'],
    ['키가 빈 값', URL_OK, '', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'],
  ])('SEC: %s이면 어느 값을 .env에 넣을지 한국어로 알려 준다', (_label, url, key, name) => {
    expect(() => readSupabaseEnv(env(url, key))).toThrow(SupabaseConfigError);
    expect(() => readSupabaseEnv(env(url, key))).toThrow(name);
    expect(() => readSupabaseEnv(env(url, key))).toThrow(/\.env/);
  });

  it.each(['abcdefghijklmnop.supabase.co', 'not a url', 'ftp://abc.supabase.co'])(
    'SEC: URL 형식이 아니면(%s) 거부한다',
    (url) => {
      expect(() => readSupabaseEnv(env(url, PUBLISHABLE))).toThrow(/URL 형식/);
    },
  );

  it.each(['http://localhost:54321', 'http://127.0.0.1:54321', 'http://10.0.2.2:54321'])(
    'SEC: 로컬 개발 주소(%s)는 http도 받는다',
    (url) => {
      expect(readSupabaseEnv(env(url, PUBLISHABLE)).url).toBe(url);
    },
  );

  it.each(['http://abcdefghijklmnop.supabase.co', 'http://192.168.0.10:54321'])(
    'SEC: 로컬이 아닌 주소(%s)는 https만 받는다',
    (url) => {
      expect(() => readSupabaseEnv(env(url, PUBLISHABLE))).toThrow(/https/);
    },
  );

  it.each(['authenticated', 'supabase_admin', 'postgres'])(
    'SEC: role이 anon이 아닌 JWT 키(%s)는 거부하고, 오류 메시지에 키 값을 넣지 않는다',
    (role) => {
      const key = fakeJwt({ role, ref: 'abcdefghijklmnop' });
      expect(() => readSupabaseEnv(env(URL_OK, key))).toThrow(SupabaseConfigError);
      expect(() => readSupabaseEnv(env(URL_OK, key))).toThrow(/anon/);
      try {
        readSupabaseEnv(env(URL_OK, key));
      } catch (e) {
        expect((e as Error).message).not.toContain(key);
      }
    },
  );

  it('SEC: JWT 모양인데 payload를 읽을 수 없거나 role이 없으면 거부한다', () => {
    expect(() => readSupabaseEnv(env(URL_OK, 'aaa.%%%.bbb'))).toThrow(SupabaseConfigError);
    expect(() => readSupabaseEnv(env(URL_OK, fakeJwt({ ref: 'abcdefghijklmnop' })))).toThrow(SupabaseConfigError);
  });

  it('SEC: service_role JWT 키는 거부하고, 오류 메시지에 키 값을 넣지 않는다', () => {
    const secret = fakeJwt({ role: 'service_role', ref: 'abcdefghijklmnop' });
    let message = '';
    try {
      readSupabaseEnv(env(URL_OK, secret));
    } catch (e) {
      expect(e).toBeInstanceOf(SupabaseConfigError);
      message = (e as Error).message;
    }
    expect(message).toMatch(/service_role/);
    expect(message).not.toContain(secret);
  });

  it('SEC: sb_secret_ 키는 거부하고, 오류 메시지에 키 값을 넣지 않는다', () => {
    const secret = 'sb_secret_zzzzzzzzzzzz';
    expect(() => readSupabaseEnv(env(URL_OK, secret))).toThrow(SupabaseConfigError);
    try {
      readSupabaseEnv(env(URL_OK, secret));
    } catch (e) {
      expect((e as Error).message).not.toContain(secret);
    }
  });
});

describe('createSupabaseClient', () => {
  it('REC-R14: 응답 없는 요청은 시간 제한 뒤 오류로 끝난다(쿼리·업로드가 영원히 멈추지 않게)', async () => {
    const storage = {
      getItem: jest.fn(async () => null),
      setItem: jest.fn(async () => undefined),
      removeItem: jest.fn(async () => undefined),
    };
    const hang = jest.fn(
      (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    ) as unknown as typeof fetch;
    const client = createSupabaseClient({ url: URL_OK, anonKey: PUBLISHABLE }, storage, { fetch: hang, timeoutMs: 20 });
    // 쓰기는 postgrest-js가 자동 재시도하지 않아 시간 제한 하나만 본다.
    const { error } = await client.from('groups').insert({ name: 'x' });
    expect(error).not.toBeNull();
    expect(hang).toHaveBeenCalled();
  });

  it('AUTH-R8: 주어진 저장소로 세션을 읽고, URL 콜백 감지 없이 PKCE를 쓴다', async () => {
    const storage = {
      getItem: jest.fn(async () => null),
      setItem: jest.fn(async () => undefined),
      removeItem: jest.fn(async () => undefined),
    };
    const client = createSupabaseClient({ url: URL_OK, anonKey: PUBLISHABLE }, storage);
    const { data } = await client.auth.getSession();
    expect(data.session).toBeNull();
    expect(storage.getItem).toHaveBeenCalled();
    // 내부 설정(공개 API가 없어 비공개 필드로 확인한다)
    const auth = client.auth as unknown as {
      flowType: string;
      detectSessionInUrl: boolean;
      persistSession: boolean;
      autoRefreshToken: boolean;
    };
    expect(auth.flowType).toBe('pkce');
    expect(auth.detectSessionInUrl).toBe(false);
    expect(auth.persistSession).toBe(true);
    expect(auth.autoRefreshToken).toBe(true);
    await client.auth.stopAutoRefresh();
  });
});

describe('bindAutoRefresh', () => {
  function fakeAppState(initial: string | null) {
    let listener: ((s: string) => void) | null = null;
    const remove = jest.fn(() => {
      listener = null;
    });
    const appState: AppStateLike = {
      currentState: initial,
      addEventListener: (_type, l) => {
        listener = l;
        return { remove };
      },
    };
    return { appState, remove, emit: (s: string) => listener?.(s), hasListener: () => listener !== null };
  }

  function fakeAuth(): AutoRefreshLike & { calls: string[] } {
    const calls: string[] = [];
    return {
      calls,
      startAutoRefresh: async () => {
        calls.push('start');
      },
      stopAutoRefresh: async () => {
        calls.push('stop');
      },
    };
  }

  it('AUTH-R8: 앱이 앞에 있으면 갱신을 켜고, 뒤로 가면 끈다', () => {
    const { appState, emit } = fakeAppState('active');
    const auth = fakeAuth();
    bindAutoRefresh(appState, auth);
    expect(auth.calls).toEqual(['start']);
    emit('background');
    emit('inactive');
    emit('active');
    expect(auth.calls).toEqual(['start', 'stop', 'stop', 'start']);
  });

  it('AUTH-R8: 백그라운드에서 시작하면 갱신을 끈 채로 둔다', () => {
    const { appState } = fakeAppState('background');
    const auth = fakeAuth();
    bindAutoRefresh(appState, auth);
    expect(auth.calls).toEqual(['stop']);
  });

  it('AUTH-R8: 백그라운드에서 시작 → 초기화 끝에 auth-js가 start를 불러도 결국 stop 상태', async () => {
    const { appState } = fakeAppState('background');
    const auth = fakeAuth();
    let finishInit!: () => void;
    const ready = new Promise<void>((resolve) => {
      finishInit = () => {
        // auth-js _initialize()의 finally가 비브라우저에서 startAutoRefresh()를 부르는 것을 흉내 낸다
        void auth.startAutoRefresh();
        resolve();
      };
    });
    bindAutoRefresh(appState, auth, ready);
    expect(auth.calls).toEqual(['stop']);
    finishInit();
    await ready;
    await Promise.resolve();
    expect(auth.calls).toEqual(['stop', 'start', 'stop']);
  });

  it('AUTH-R8: 초기화 전에 앞으로 오면 초기화 뒤에도 start 상태', async () => {
    const { appState, emit } = fakeAppState('background');
    const auth = fakeAuth();
    let finishInit!: () => void;
    const ready = new Promise<void>((resolve) => (finishInit = resolve));
    bindAutoRefresh(appState, auth, ready);
    emit('active');
    appState.currentState = 'active';
    finishInit();
    await ready;
    await Promise.resolve();
    expect(auth.calls[auth.calls.length - 1]).toBe('start');
  });

  it('AUTH-R8: 초기화가 실패해도 현재 AppState를 다시 적용한다', async () => {
    const { appState } = fakeAppState('background');
    const auth = fakeAuth();
    bindAutoRefresh(appState, auth, Promise.reject(new Error('init failed')));
    await new Promise((r) => setTimeout(r, 0));
    expect(auth.calls).toEqual(['stop', 'stop']);
  });

  it('AUTH-R8: 해제한 뒤 초기화가 끝나면 다시 적용하지 않는다', async () => {
    const { appState } = fakeAppState('background');
    const auth = fakeAuth();
    let finishInit!: () => void;
    const ready = new Promise<void>((resolve) => (finishInit = resolve));
    const unbind = bindAutoRefresh(appState, auth, ready);
    unbind();
    finishInit();
    await ready;
    await Promise.resolve();
    expect(auth.calls).toEqual(['stop']);
  });

  it('AUTH-R8: 실제 auth-js 클라이언트도 백그라운드 시작이면 초기화 뒤 갱신 타이머가 없다', async () => {
    const storage = {
      getItem: jest.fn(async () => null),
      setItem: jest.fn(async () => undefined),
      removeItem: jest.fn(async () => undefined),
    };
    const client = createSupabaseClient({ url: URL_OK, anonKey: PUBLISHABLE }, storage);
    const { appState } = fakeAppState('background');
    const ready = client.auth.initialize();
    bindAutoRefresh(appState, client.auth, ready);
    await ready;
    await new Promise((r) => setTimeout(r, 0));
    expect((client.auth as unknown as { autoRefreshTicker: unknown }).autoRefreshTicker).toBeNull();
    await client.auth.stopAutoRefresh();
  });

  it('AUTH-R8: 해제 함수를 부르면 구독을 끊고 더는 반응하지 않는다', () => {
    const { appState, emit, remove, hasListener } = fakeAppState('active');
    const auth = fakeAuth();
    const unbind = bindAutoRefresh(appState, auth);
    unbind();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(hasListener()).toBe(false);
    emit('background');
    expect(auth.calls).toEqual(['start']);
  });
});
