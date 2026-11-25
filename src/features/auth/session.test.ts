import { createSessionController } from './session';

type Listener = (event: string, session: unknown) => void;

const authError = (status: number) => Object.assign(new Error('x'), { name: 'AuthApiError', status });
const rawSession = (id = 'u1') => ({
  user: { id, user_metadata: { name: '카카오이름' }, app_metadata: { provider: 'kakao' } },
});

function setup(getSession: () => Promise<{ data: { session: unknown }; error: unknown }>) {
  let listener: Listener = () => undefined;
  const unsubscribe = jest.fn();
  const signOut = jest.fn(async (_o: { scope: 'local' }) => ({ error: null as unknown }));
  const auth = {
    getSession: jest.fn(getSession),
    onAuthStateChange: jest.fn((cb: Listener) => {
      listener = cb;
      return { data: { subscription: { unsubscribe } } };
    }),
    signOut,
  };
  const controller = createSessionController(auth);
  return { controller, auth, signOut, unsubscribe, emit: (e: string, s: unknown) => listener(e, s) };
}

describe('createSessionController', () => {
  it('AUTH-R8: 시작 전에는 loading, 저장된 세션이 있으면 ready로 세션 정보를 준다', async () => {
    const t = setup(async () => ({ data: { session: rawSession() }, error: null }));
    expect(t.controller.getSnapshot()).toEqual({ status: 'loading', session: null });
    await t.controller.start();
    expect(t.controller.getSnapshot()).toEqual({
      status: 'ready',
      session: { userId: 'u1', userMetadata: { name: '카카오이름' }, provider: 'kakao' },
    });
  });

  it('AUTH-R3: 세션이 없으면 ready에 세션 null(로그인 화면)', async () => {
    const t = setup(async () => ({ data: { session: null }, error: null }));
    await t.controller.start();
    expect(t.controller.getSnapshot()).toEqual({ status: 'ready', session: null });
  });

  it('AUTH-R8: 갱신이 인증 오류(토큰 무효)로 실패하면 로컬 세션을 지우고 로그인으로 보낸다', async () => {
    const t = setup(async () => ({ data: { session: null }, error: authError(400) }));
    await t.controller.start();
    expect(t.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(t.controller.getSnapshot()).toEqual({ status: 'ready', session: null });
  });

  it('AUTH-R8: 네트워크 오류면 세션을 지우지 않고 error 상태로 다시 시도하게 한다', async () => {
    let fail = true;
    const t = setup(async () =>
      fail
        ? { data: { session: null }, error: new TypeError('Network request failed') }
        : { data: { session: rawSession() }, error: null },
    );
    await t.controller.start();
    expect(t.signOut).not.toHaveBeenCalled();
    expect(t.controller.getSnapshot()).toEqual({ status: 'error', session: null });
    fail = false;
    await t.controller.start();
    expect(t.controller.getSnapshot().status).toBe('ready');
    expect(t.controller.getSnapshot().session?.userId).toBe('u1');
  });

  it('AUTH-R8: getSession이 던져도 error 상태로 둔다', async () => {
    const t = setup(async () => {
      throw new Error('boom');
    });
    await t.controller.start();
    expect(t.controller.getSnapshot()).toEqual({ status: 'error', session: null });
  });

  it('AUTH-R1, R9: 로그인·로그아웃 이벤트로 상태가 바뀌고 구독자에게 알린다', async () => {
    const t = setup(async () => ({ data: { session: null }, error: null }));
    const listener = jest.fn();
    const off = t.controller.subscribe(listener);
    await t.controller.start();
    listener.mockClear();
    t.emit('SIGNED_IN', rawSession('u2'));
    expect(t.controller.getSnapshot().session?.userId).toBe('u2');
    expect(listener).toHaveBeenCalledTimes(1);
    t.emit('SIGNED_OUT', null);
    expect(t.controller.getSnapshot()).toEqual({ status: 'ready', session: null });
    off();
    listener.mockClear();
    t.emit('SIGNED_IN', rawSession('u3'));
    expect(listener).not.toHaveBeenCalled();
  });

  it('AUTH-R8: 모양이 이상한 세션은 로그인 안 된 것으로 본다', async () => {
    const t = setup(async () => ({ data: { session: { user: {} } }, error: null }));
    await t.controller.start();
    expect(t.controller.getSnapshot()).toEqual({ status: 'ready', session: null });
  });

  it('AUTH-R8: dispose하면 auth 구독을 끊는다', () => {
    const t = setup(async () => ({ data: { session: null }, error: null }));
    t.controller.dispose();
    expect(t.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
