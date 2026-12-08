import { useEffect } from 'react';
import { AppState } from 'react-native';

import { DISMISS_QUEUE_STORAGE_KEY } from './dismiss-queue';
import { resetHandledAlarmResponses, useChallengeAlarmNotifications } from './use-alarm-notifications';

// 기기 모듈과 React 효과를 가짜로 바꿔 훅 연결부를 확인한다(src/lib/push/hooks.test.ts와 같은 방식).
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: jest.fn(),
  useRef: (init: unknown) => ({ current: init }),
}));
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
const mockRpc = jest.fn(async (_n: string, _a: unknown) => ({ data: null, error: null as unknown }));
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));
const mockCanRecord = jest.fn(async (_id: string) => true);
jest.mock('@/src/features/challenge-tab', () => ({ useCanRecordNow: () => mockCanRecord }));
jest.mock('@/src/features/records', () => ({ useUploadJobs: () => [] }));
type Listener = (x: unknown) => void;
const mockN = {
  last: null as unknown,
  listener: null as Listener | null,
  remove: jest.fn(),
  dismissed: [] as string[],
};
jest.mock('expo-notifications', () => ({
  getLastNotificationResponseAsync: jest.fn(async () => mockN.last),
  addNotificationResponseReceivedListener: (l: Listener) => {
    mockN.listener = l;
    return { remove: mockN.remove };
  },
  dismissNotificationAsync: jest.fn(async (id: string) => {
    mockN.dismissed.push(id);
  }),
}));

const RUN = '7a9d1e22-8b4c-4f60-a1d3-5e6f7a8b9c0d';
const C = '22222222-2222-4222-8222-222222222222';
const G = '11111111-1111-4111-8111-111111111111';
const DEFAULT = 'expo.modules.notifications.actions.DEFAULT';
const data = { kind: 'challenge_alarm', runId: RUN, challengeId: C, groupId: G };
const effects = () => (useEffect as jest.Mock).mock.calls.map((c) => c[0] as () => (() => void) | void);
const flush = () => new Promise((r) => setTimeout(r, 0));
const response = (id: string, action: string, d: unknown) => ({
  actionIdentifier: action,
  notification: { request: { identifier: id, content: { data: d } } },
});
let appListeners: ((s: string) => void)[] = [];

beforeEach(() => {
  jest.clearAllMocks();
  resetHandledAlarmResponses();
  mockSecure.clear();
  mockN.last = null;
  mockN.listener = null;
  mockN.dismissed = [];
  mockRpc.mockImplementation(async () => ({ data: null, error: null }));
  mockCanRecord.mockImplementation(async () => true);
  appListeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, l: (s: string) => void) => {
    appListeners.push(l);
    return { remove: jest.fn() };
  }) as never);
});

function useMount() {
  const navigate = jest.fn();
  useChallengeAlarmNotifications('u1', { navigate });
  const cleanups = effects().map((e) => e());
  return { navigate, cleanup: () => cleanups.forEach((c) => c?.()) };
}

describe('useChallengeAlarmNotifications', () => {
  it('CHL-R22: [기록하기]는 지금 기록할 수 있으면 촬영 화면, 아니면 챌린지 탭', async () => {
    const { navigate } = useMount();
    mockN.listener?.(response('n1', 'record', data));
    await flush();
    expect(mockCanRecord).toHaveBeenCalledWith(C);
    expect(navigate).toHaveBeenLastCalledWith(`/record/${C}`);
    mockCanRecord.mockImplementation(async () => false);
    mockN.listener?.(response('n2', DEFAULT, data));
    await flush();
    expect(navigate).toHaveBeenLastCalledWith('/');
  });

  it('CHL-R22: [무시]는 이동하지 않고 알림을 치우고 dismiss_challenge_alarm을 부른다', async () => {
    const { navigate } = useMount();
    mockN.listener?.(response('n1', 'dismiss', data));
    await flush();
    await flush();
    expect(navigate).not.toHaveBeenCalled();
    expect(mockN.dismissed).toEqual(['n1']);
    expect(mockRpc).toHaveBeenCalledWith('dismiss_challenge_alarm', { p_run_id: RUN });
    expect(mockSecure.has(DISMISS_QUEUE_STORAGE_KEY)).toBe(false);
  });

  it('CHL-R22: 무시가 실패하면 남겨 두고 앱이 앞으로 올 때 다시 보낸다', async () => {
    mockRpc.mockImplementation(async () => ({ data: null, error: { message: 'offline' } }));
    useMount();
    mockN.listener?.(response('n1', 'dismiss', data));
    await flush();
    await flush();
    expect(JSON.parse(mockSecure.get(DISMISS_QUEUE_STORAGE_KEY) ?? '[]')).toEqual([RUN]);
    mockRpc.mockImplementation(async () => ({ data: null, error: null }));
    appListeners.forEach((l) => l('active'));
    await flush();
    await flush();
    expect(mockSecure.has(DISMISS_QUEUE_STORAGE_KEY)).toBe(false);
  });

  it('CHL-R22: 콜드 스타트의 마지막 응답을 처리하고 같은 응답은 한 번만, 챌린지 알림이 아니면 건드리지 않는다', async () => {
    mockN.last = response('n3', 'record', data);
    const { navigate, cleanup } = useMount();
    await flush();
    mockN.listener?.(mockN.last);
    await flush();
    expect(navigate).toHaveBeenCalledTimes(1);
    mockN.listener?.(response('n4', DEFAULT, { kind: 'chat', groupId: G }));
    await flush();
    expect(navigate).toHaveBeenCalledTimes(1);
    cleanup();
    expect(mockN.remove).toHaveBeenCalled();
  });
});
