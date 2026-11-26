import { useEffect } from 'react';
import { AppState } from 'react-native';

import {
  clearDevicePushToken,
  deleteDevicePushToken,
  pushTokenStore,
  readDevicePushToken,
  rememberDevicePushToken,
} from './device-token';
import { FORGET_TOKENS_STORAGE_KEY } from './forget-queue';
import { useForgetPushTokens } from './use-forget-push-tokens';
import { useNotificationPermission } from './use-notification-permission';
import { easProjectId, usePushRegistration } from './use-push-registration';
import { resetHandledPushResponses, usePushResponse } from './use-push-response';

// 기기 모듈(expo-notifications 등)과 React 효과를 가짜로 바꿔 훅 연결부를 확인한다.
const mockSecure = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => {
    mockSecure.set(k, v);
  },
  deleteItemAsync: async (k: string) => {
    mockSecure.delete(k);
  },
}));
const mockRpc = jest.fn(async (_n: string, _a: unknown) => ({ error: null as unknown }));
const mockEq = jest.fn(async (_c: string, _v: string) => ({ error: null as unknown }));
const mockClient = { rpc: mockRpc, from: () => ({ delete: () => ({ eq: mockEq }) }) };
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => mockClient }));
const mockConstants = { expoConfig: { extra: { eas: { projectId: 'proj' } } as unknown } };
jest.mock('expo-constants', () => ({
  __esModule: true,
  get default() {
    return mockConstants;
  },
}));
jest.mock('expo-device', () => ({ isDevice: true }));
type Listener = (x: unknown) => void;
const mockN = {
  perm: 'granted',
  requestPerm: 'granted',
  last: null as unknown,
  responseListener: null as Listener | null,
  receivedListener: null as Listener | null,
  removeResponse: jest.fn(),
  removeReceived: jest.fn(),
};
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: mockN.perm })),
  requestPermissionsAsync: jest.fn(async () => ({ status: mockN.requestPerm })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[t1]' })),
  getLastNotificationResponseAsync: jest.fn(async () => mockN.last),
  addNotificationResponseReceivedListener: (l: Listener) => {
    mockN.responseListener = l;
    return { remove: mockN.removeResponse };
  },
  addNotificationReceivedListener: (l: Listener) => {
    mockN.receivedListener = l;
    return { remove: mockN.removeReceived };
  },
}));
const mockSetState = jest.fn();
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: jest.fn(),
  useState: (init: unknown) => [init, mockSetState],
  useRef: (init: unknown) => ({ current: init }),
}));

const lastEffect = () => (useEffect as jest.Mock).mock.calls.at(-1)?.[0] as () => (() => void) | void;
const flush = () => new Promise((r) => setTimeout(r, 0));
let appListeners: ((s: string) => void)[] = [];
const appRemove = jest.fn();

const G = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
const response = (id: string, action: string, data: unknown) => ({
  actionIdentifier: action,
  notification: { request: { identifier: id, content: { data } } },
});

beforeEach(() => {
  jest.clearAllMocks();
  mockSecure.clear();
  mockN.perm = 'granted';
  mockN.requestPerm = 'granted';
  mockN.last = null;
  appListeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, l: (s: string) => void) => {
    appListeners.push(l);
    return { remove: appRemove };
  }) as never);
  resetHandledPushResponses();
});

describe('device token', () => {
  it('AUTH-R9: 저장된 토큰 읽기·지우기, 서버 행 지우기', async () => {
    await expect(readDevicePushToken()).resolves.toBeNull();
    await pushTokenStore.save({ userId: 'u1', token: 'ExponentPushToken[t1]' });
    await expect(readDevicePushToken()).resolves.toEqual({ userId: 'u1', token: 'ExponentPushToken[t1]' });
    await clearDevicePushToken();
    await expect(readDevicePushToken()).resolves.toBeNull();
    await deleteDevicePushToken('ExponentPushToken[t1]');
    expect(mockEq).toHaveBeenCalledWith('token', 'ExponentPushToken[t1]');
  });
});

describe('useForgetPushTokens(#103)', () => {
  it('AUTH-R9: 앱 시작과 앞으로 올 때 지울 목록을 forget_push_token으로 지우고, 성공하면 목록에서 뺀다', async () => {
    await rememberDevicePushToken({ userId: 'u1', token: 'ExponentPushToken[old]' });
    mockRpc.mockResolvedValueOnce({ error: new Error('offline') });
    useForgetPushTokens();
    const cleanup = lastEffect()() as () => void;
    await flush();
    expect(mockRpc).toHaveBeenCalledWith('forget_push_token', { p_token: 'ExponentPushToken[old]', p_user_id: 'u1' });
    // 실패하면 남겨 둔다
    expect(mockSecure.has(FORGET_TOKENS_STORAGE_KEY)).toBe(true);
    appListeners.forEach((l) => l('background'));
    await flush();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    appListeners.forEach((l) => l('active'));
    await flush();
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockSecure.has(FORGET_TOKENS_STORAGE_KEY)).toBe(false);
    cleanup();
    expect(appRemove).toHaveBeenCalled();
  });

  it('AUTH-R9: 같은 토큰을 다시 등록하면 지울 목록에서 빠져 뒤이은 flush가 지우지 않음', async () => {
    await rememberDevicePushToken({ userId: 'u1', token: 'ExponentPushToken[t1]' });
    usePushRegistration('u1', Promise.resolve());
    lastEffect()();
    await flush();
    await flush();
    expect(mockRpc).toHaveBeenCalledWith(
      'register_push_token',
      expect.objectContaining({ p_token: 'ExponentPushToken[t1]' }),
    );
    expect(mockSecure.has(FORGET_TOKENS_STORAGE_KEY)).toBe(false);
    useForgetPushTokens();
    lastEffect()();
    await flush();
    expect(mockRpc).not.toHaveBeenCalledWith('forget_push_token', expect.anything());
  });
});

describe('usePushRegistration', () => {
  it('AUTH-R7: 로그인하면 등록하고, 로그인 전에는 아무것도 하지 않는다', async () => {
    usePushRegistration(null, Promise.resolve());
    expect(lastEffect()()).toBeUndefined();

    usePushRegistration('u1', Promise.resolve());
    const cleanup = lastEffect()() as () => void;
    await flush();
    expect(mockRpc).toHaveBeenCalledWith('register_push_token', {
      p_token: 'ExponentPushToken[t1]',
      p_platform: 'ios',
    });
    await expect(pushTokenStore.read()).resolves.toEqual({ userId: 'u1', token: 'ExponentPushToken[t1]' });
    // 등록됐으면 앞으로 와도 다시 하지 않는다
    appListeners[0]?.('active');
    await flush();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    cleanup();
    expect(appRemove).toHaveBeenCalled();
  });

  it('AUTH-R7: 거부·실패했으면 앱이 앞으로 올 때 다시 시도한다(겹쳐 돌지 않음)', async () => {
    mockN.perm = 'denied';
    usePushRegistration('u1', Promise.resolve());
    lastEffect()();
    await flush();
    expect(mockRpc).not.toHaveBeenCalled();
    mockN.perm = 'granted';
    mockRpc.mockRejectedValueOnce(new Error('offline'));
    appListeners[0]?.('background');
    appListeners[0]?.('active');
    appListeners[0]?.('active');
    await flush();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    appListeners[0]?.('active');
    await flush();
    expect(mockRpc).toHaveBeenCalledTimes(2);
  });

  it('AUTH-R7: 알림 설정(Android 채널)이 끝난 뒤에 등록한다', async () => {
    const { getPermissionsAsync } = jest.requireMock('expo-notifications') as { getPermissionsAsync: jest.Mock };
    let configured: () => void = () => undefined;
    usePushRegistration('u1', new Promise<void>((r) => (configured = r)));
    lastEffect()();
    await flush();
    expect(getPermissionsAsync).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
    configured();
    await flush();
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('AUTH-R9: 정리(로그아웃) 뒤에는 진행 중이던 등록이 토큰을 등록·저장하지 않는다', async () => {
    usePushRegistration('u1', Promise.resolve());
    const cleanup = lastEffect()() as () => void;
    cleanup();
    await flush();
    expect(mockRpc).not.toHaveBeenCalled();
    await expect(pushTokenStore.read()).resolves.toBeNull();

    // 등록 요청이 나간 뒤에 정리되면 저장하지 않는다
    let answer: () => void = () => undefined;
    mockRpc.mockImplementationOnce(
      () => new Promise((r) => (answer = () => r({ error: null }))) as ReturnType<typeof mockRpc>,
    );
    usePushRegistration('u1', Promise.resolve());
    const cleanup2 = lastEffect()() as () => void;
    await flush();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    cleanup2();
    answer();
    await flush();
    await expect(pushTokenStore.read()).resolves.toBeNull();
  });

  it('AUTH-R7: EAS 프로젝트 id가 없으면 null(등록 건너뜀)', () => {
    expect(easProjectId()).toBe('proj');
    mockConstants.expoConfig.extra = {};
    expect(easProjectId()).toBeNull();
    mockConstants.expoConfig.extra = { eas: { projectId: '' } };
    expect(easProjectId()).toBeNull();
    mockConstants.expoConfig.extra = { eas: { projectId: 'proj' } };
  });
});

describe('useNotificationPermission', () => {
  it('CHAT-R10: 처음과 앞으로 올 때 권한을 읽고, 정리 뒤에는 상태를 바꾸지 않는다', async () => {
    expect(useNotificationPermission()).toBeNull();
    mockN.perm = 'denied';
    const cleanup = lastEffect()() as () => void;
    await flush();
    expect(mockSetState).toHaveBeenLastCalledWith('denied');
    mockN.perm = 'granted';
    appListeners[0]?.('background');
    appListeners[0]?.('active');
    await flush();
    expect(mockSetState).toHaveBeenLastCalledWith('granted');
    mockN.perm = 'undetermined';
    appListeners[0]?.('active');
    await flush();
    expect(mockSetState).toHaveBeenLastCalledWith('undetermined');
    const { getPermissionsAsync } = jest.requireMock('expo-notifications') as { getPermissionsAsync: jest.Mock };
    getPermissionsAsync.mockRejectedValueOnce(new Error('x'));
    appListeners[0]?.('active');
    await flush();
    expect(mockSetState).toHaveBeenLastCalledWith(null);
    cleanup();
    mockSetState.mockClear();
    appListeners[0]?.('active');
    await flush();
    expect(mockSetState).not.toHaveBeenCalled();
    expect(appRemove).toHaveBeenCalled();
  });
});

describe('usePushResponse', () => {
  it('CHAT-R8: 콜드 스타트 응답과 리스너 응답을 한 번씩만 처리해 이동한다', async () => {
    mockN.last = response('n1', 'expo.modules.notifications.actions.DEFAULT', { kind: 'chat', groupId: G });
    const navigate = jest.fn();
    usePushResponse({ canRecord: async () => true, navigate });
    const cleanup = lastEffect()() as () => void;
    await flush();
    expect(navigate).toHaveBeenCalledWith({ path: `/group/${G}?tab=chat`, overTabs: false });
    // 같은 응답이 리스너로 또 와도 한 번만
    mockN.responseListener?.(mockN.last);
    await flush();
    expect(navigate).toHaveBeenCalledTimes(1);

    mockN.responseListener?.(response('n2', 'record', { kind: 'nudge', challengeId: C, groupId: G }));
    await flush();
    expect(navigate).toHaveBeenLastCalledWith({ path: `/record/${C}`, overTabs: false });

    // 챙겨주기 등 부팅 data가 아니면 이동하지 않는다
    mockN.responseListener?.(response('n3', 'expo.modules.notifications.actions.DEFAULT', { kind: 'care_reminder' }));
    await flush();
    expect(navigate).toHaveBeenCalledTimes(2);

    cleanup();
    expect(mockN.removeResponse).toHaveBeenCalled();
    expect(mockN.removeReceived).toHaveBeenCalled();
    // 정리한 뒤 끝난 응답으로는 이동하지 않는다
    mockN.responseListener?.(
      response('n4', 'expo.modules.notifications.actions.DEFAULT', { kind: 'chat', groupId: G }),
    );
    await flush();
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('CHAT-R12: 앱이 켜져 있을 때 받은 부팅 푸시를 알린다(배지 다시 읽기용)', async () => {
    const onForeground = jest.fn();
    usePushResponse({ canRecord: async () => false, navigate: jest.fn(), onForeground });
    lastEffect()();
    await flush();
    mockN.receivedListener?.({ request: { identifier: 'r1', content: { data: { kind: 'chat', groupId: G } } } });
    mockN.receivedListener?.({ request: { identifier: 'r2', content: { data: { kind: 'care_reminder' } } } });
    expect(onForeground).toHaveBeenCalledTimes(1);
    expect(onForeground).toHaveBeenCalledWith({ kind: 'chat', groupId: G });
    // onForeground가 없어도 된다
    usePushResponse({ canRecord: async () => false, navigate: jest.fn() });
    lastEffect()();
    mockN.receivedListener?.({ request: { identifier: 'r3', content: { data: { kind: 'chat', groupId: G } } } });
  });

  it('CHAT-R8: 콜드 스타트 응답을 읽지 못해도 던지지 않는다', async () => {
    const { getLastNotificationResponseAsync } = jest.requireMock('expo-notifications') as {
      getLastNotificationResponseAsync: jest.Mock;
    };
    getLastNotificationResponseAsync.mockRejectedValueOnce(new Error('x'));
    const navigate = jest.fn();
    usePushResponse({ canRecord: async () => false, navigate });
    lastEffect()();
    await flush();
    expect(navigate).not.toHaveBeenCalled();
  });
});
