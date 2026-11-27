import { useEffect } from 'react';
import { resetHandledCareResponses, useCareNotifications } from './use-care-notifications';

// 기기 모듈과 React 효과를 가짜로 바꿔 훅 연결부를 확인한다(src/lib/push/hooks.test.ts와 같은 방식).
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: jest.fn(),
  useRef: (init: unknown) => ({ current: init }),
}));
const mockRpc = jest.fn(async (_n: string, _a: unknown) => ({ error: null as unknown }));
jest.mock('@/src/lib/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));
const mockInvalidate = jest.fn(async (_f: unknown) => undefined);
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: mockInvalidate }) }));
type Listener = (x: unknown) => void;
const mockN = { last: null as unknown, listener: null as Listener | null, remove: jest.fn() };
jest.mock('expo-notifications', () => ({
  getLastNotificationResponseAsync: jest.fn(async () => mockN.last),
  addNotificationResponseReceivedListener: (l: Listener) => {
    mockN.listener = l;
    return { remove: mockN.remove };
  },
}));

const R1 = '7a9d1e22-8b4c-4f60-a1d3-5e6f7a8b9c0d';
const G1 = 'c2d4e6f8-1a3b-4c5d-8e7f-9a0b1c2d3e4f';
const DEFAULT = 'expo.modules.notifications.actions.DEFAULT';
const lastEffect = () => (useEffect as jest.Mock).mock.calls.at(-1)?.[0] as () => (() => void) | void;
const flush = () => new Promise((r) => setTimeout(r, 0));
const response = (id: string, action: string, data: unknown) => ({
  actionIdentifier: action,
  notification: { request: { identifier: id, content: { data } } },
});

beforeEach(() => {
  jest.clearAllMocks();
  resetHandledCareResponses();
  mockN.last = null;
  mockN.listener = null;
  mockRpc.mockImplementation(async () => ({ error: null }));
});

function useMount(navigate = jest.fn()) {
  useCareNotifications({ navigate });
  const cleanup = lastEffect()();
  return { navigate, cleanup: cleanup as () => void };
}

describe('useCareNotifications', () => {
  it('CARE-R4: 확인 버튼으로 앱이 열리면 확인 RPC를 부르고 챙겨주기 쿼리를 다시 읽은 뒤 확인 모달을 연다', async () => {
    const { navigate } = useMount();
    mockN.listener?.(response('n1', 'ack', { kind: 'care_reminder', reminderId: R1 }));
    await flush();
    expect(mockRpc).toHaveBeenCalledWith('acknowledge_reminder', { p_reminder_id: R1 });
    expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ['care'] });
    expect(navigate).toHaveBeenCalledWith(`/(modals)/care-ack/${R1}`);
  });

  it('CARE-R4: 확인이 실패하면 쿼리를 다시 읽지 않고 확인 모달만 연다', async () => {
    mockRpc.mockImplementation(async () => ({ error: { code: 'P0001', message: 'care_closed' } }));
    const { navigate } = useMount();
    mockN.listener?.(response('n1', 'ack', { kind: 'care_reminder', reminderId: R1 }));
    await flush();
    expect(mockInvalidate).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(`/(modals)/care-ack/${R1}`);
  });

  it('CARE-R4: 앱이 꺼져 있다가 알림으로 열리면(콜드 스타트) 마지막 응답을 처리하고, 같은 응답은 한 번만 처리한다', async () => {
    mockN.last = response('n2', DEFAULT, { kind: 'care_reminder', reminderId: R1 });
    const { navigate } = useMount();
    await flush();
    mockN.listener?.(mockN.last);
    await flush();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(`/(modals)/care-ack/${R1}`);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('CARE-R4: 챙겨주기가 아닌 알림 응답은 건드리지 않는다', async () => {
    const { navigate } = useMount();
    mockN.listener?.(response('n3', DEFAULT, { kind: 'chat', groupId: R1 }));
    mockN.listener?.(null);
    await flush();
    expect(navigate).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('CARE-R4: 떼어 낸 뒤 도착한 콜드 스타트 응답은 확인·이동하지 않고 리스너를 지운다', async () => {
    mockN.last = response('n4', 'ack', { kind: 'care_reminder', reminderId: R1 });
    const { navigate, cleanup } = useMount();
    cleanup();
    await flush();
    expect(mockN.remove).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

describe('useCareNotifications 콜드 스타트·중복', () => {
  it('CARE-R4: 콜드 스타트의 확인 버튼은 확인 RPC를 한 번만 부르고, 같은 응답이 리스너로 다시 와도 다시 부르지 않는다', async () => {
    mockN.last = response('n5', 'ack', { kind: 'care_reminder', reminderId: R1 });
    const { navigate } = useMount();
    await flush();
    mockN.listener?.(mockN.last);
    await flush();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(`/(modals)/care-ack/${R1}`);
  });

  it('CARE-R9: 그만 받기 통보 본문 탭은 그룹 챙겨주기 탭을 연다', async () => {
    const { navigate } = useMount();
    mockN.listener?.(response('n6', DEFAULT, { kind: 'care_status', groupId: G1 }));
    await flush();
    expect(navigate).toHaveBeenCalledWith(`/group/${G1}?tab=care`);
    expect(mockRpc).not.toHaveBeenCalled();
  });
});
