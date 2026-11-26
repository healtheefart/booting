import { pushPlatform, runPushRegistration, type PushRegistrationDeps } from './register';
import type { StoredPushToken } from './token-store';

const T = 'ExponentPushToken[new]';
const OLD = 'ExponentPushToken[old]';

function deps(over: Partial<PushRegistrationDeps> = {}, stored: StoredPushToken | null = null) {
  let saved = stored;
  const d: PushRegistrationDeps = {
    userId: 'u1',
    isDevice: true,
    projectId: 'proj',
    platform: 'ios',
    getPermission: jest.fn(async () => 'granted' as const),
    requestPermission: jest.fn(async () => 'granted' as const),
    getToken: jest.fn(async () => T),
    readStored: jest.fn(async () => saved),
    saveStored: jest.fn(async (v: StoredPushToken) => {
      saved = v;
    }),
    register: jest.fn(async () => undefined),
    ...over,
  };
  return { d, saved: () => saved };
}

describe('runPushRegistration', () => {
  it('AUTH-R7: 실기기·프로젝트 id·지원 플랫폼이 없으면 건너뛴다(권한도 묻지 않음)', async () => {
    for (const over of [{ isDevice: false }, { projectId: undefined }, { projectId: '' }, { platform: null }]) {
      const { d } = deps(over);
      await expect(runPushRegistration(d)).resolves.toBe('skipped');
      expect(d.getPermission).not.toHaveBeenCalled();
    }
  });

  it('AUTH-R7: 권한을 모르면 한 번 묻고, 거부하면 등록하지 않는다', async () => {
    const { d } = deps({
      getPermission: jest.fn(async () => 'undetermined' as const),
      requestPermission: jest.fn(async () => 'denied' as const),
    });
    await expect(runPushRegistration(d)).resolves.toBe('denied');
    expect(d.requestPermission).toHaveBeenCalledTimes(1);
    expect(d.getToken).not.toHaveBeenCalled();

    const already = deps({ getPermission: jest.fn(async () => 'denied' as const) });
    await expect(runPushRegistration(already.d)).resolves.toBe('denied');
    expect(already.d.requestPermission).not.toHaveBeenCalled();
  });

  it('AUTH-R9: 취소(로그아웃 등으로 정리)됐으면 등록·저장하지 않는다', async () => {
    let active = true;
    const canceledEarly = deps({ isActive: () => active, getToken: jest.fn(async () => ((active = false), T)) });
    await expect(runPushRegistration(canceledEarly.d)).resolves.toBe('skipped');
    expect(canceledEarly.d.register).not.toHaveBeenCalled();
    expect(canceledEarly.saved()).toBeNull();

    active = true;
    const canceledLate = deps({
      isActive: () => active,
      register: jest.fn(async () => {
        active = false;
      }),
    });
    await expect(runPushRegistration(canceledLate.d)).resolves.toBe('skipped');
    expect(canceledLate.d.register).toHaveBeenCalledTimes(1);
    expect(canceledLate.saved()).toBeNull();
  });

  it('AUTH-R7: 처음이면 등록하고 (사용자, 토큰)을 저장한다', async () => {
    const { d, saved } = deps({ getPermission: jest.fn(async () => 'undetermined' as const) });
    await expect(runPushRegistration(d)).resolves.toBe('registered');
    expect(d.getToken).toHaveBeenCalledWith('proj');
    expect(d.register).toHaveBeenCalledWith({ token: T, platform: 'ios', previous: null });
    expect(saved()).toEqual({ userId: 'u1', token: T });
  });

  it('AUTH-R7: 저장값과 같으면 다시 등록하지 않고, 바뀌었으면 이전 토큰과 함께 등록한다', async () => {
    const same = deps({}, { userId: 'u1', token: T });
    await expect(runPushRegistration(same.d)).resolves.toBe('unchanged');
    expect(same.d.register).not.toHaveBeenCalled();

    const changed = deps({ platform: 'android' }, { userId: 'u1', token: OLD });
    await expect(runPushRegistration(changed.d)).resolves.toBe('registered');
    expect(changed.d.register).toHaveBeenCalledWith({ token: T, platform: 'android', previous: OLD });
  });

  it('AUTH-R9: 다른 사용자로 저장된 같은 토큰이면 새 사용자로 다시 등록한다', async () => {
    const { d, saved } = deps({}, { userId: 'u0', token: T });
    await expect(runPushRegistration(d)).resolves.toBe('registered');
    expect(d.register).toHaveBeenCalledWith({ token: T, platform: 'ios', previous: null });
    expect(saved()).toEqual({ userId: 'u1', token: T });
  });

  it('AUTH-R7: 서버 등록이 실패하면 저장하지 않는다(다음에 다시 등록)', async () => {
    const { d, saved } = deps({ register: jest.fn(async () => Promise.reject(new Error('offline'))) });
    await expect(runPushRegistration(d)).rejects.toThrow('offline');
    expect(saved()).toBeNull();
  });

  it('AUTH-R7: Platform.OS는 ios·android만 push_tokens 플랫폼', () => {
    expect(pushPlatform('ios')).toBe('ios');
    expect(pushPlatform('android')).toBe('android');
    expect(pushPlatform('web')).toBeNull();
  });
});
