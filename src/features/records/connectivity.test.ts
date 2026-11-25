import { createConnectivity, isOnlineState, type NetState } from './connectivity';

function fakeNetInfo(initial: NetState) {
  let listener: (s: NetState) => void = () => undefined;
  const unsubscribe = jest.fn();
  return {
    netInfo: {
      fetch: jest.fn(async () => initial),
      addEventListener: jest.fn((l: (s: NetState) => void) => {
        listener = l;
        return unsubscribe;
      }),
    },
    emit: (s: NetState) => listener(s),
    unsubscribe,
  };
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('isOnlineState', () => {
  it('REC-R14: 연결되지 않았거나 인터넷에 닿지 않으면 오프라인', () => {
    expect(isOnlineState({ isConnected: false, isInternetReachable: false })).toBe(false);
    expect(isOnlineState({ isConnected: true, isInternetReachable: false })).toBe(false);
    expect(isOnlineState({ isConnected: false, isInternetReachable: null })).toBe(false);
  });

  it('REC-R14: 아직 모르면(null) 온라인으로 보고 시도한다', () => {
    expect(isOnlineState({ isConnected: null, isInternetReachable: null })).toBe(true);
    expect(isOnlineState({ isConnected: true, isInternetReachable: null })).toBe(true);
    expect(isOnlineState({ isConnected: true, isInternetReachable: true })).toBe(true);
  });
});

describe('createConnectivity', () => {
  it('REC-R14: 시작 전에는 온라인으로 본다', () => {
    const f = fakeNetInfo({ isConnected: true, isInternetReachable: true });
    expect(createConnectivity(f.netInfo).isOnline()).toBe(true);
  });

  it('REC-R14: 처음 조회한 상태가 오프라인이면 오프라인으로 바뀐다', async () => {
    const f = fakeNetInfo({ isConnected: false, isInternetReachable: false });
    const c = createConnectivity(f.netInfo);
    c.start(() => undefined);
    await flush();
    expect(c.isOnline()).toBe(false);
  });

  it('REC-R14: 오프라인에서 온라인으로 돌아올 때만 복구를 알린다', async () => {
    const f = fakeNetInfo({ isConnected: true, isInternetReachable: true });
    const c = createConnectivity(f.netInfo);
    const onRecovered = jest.fn();
    c.start(onRecovered);
    await flush();
    f.emit({ isConnected: true, isInternetReachable: true });
    expect(onRecovered).not.toHaveBeenCalled();
    f.emit({ isConnected: false, isInternetReachable: false });
    expect(c.isOnline()).toBe(false);
    expect(onRecovered).not.toHaveBeenCalled();
    f.emit({ isConnected: true, isInternetReachable: true });
    expect(c.isOnline()).toBe(true);
    expect(onRecovered).toHaveBeenCalledTimes(1);
  });

  it('REC-R14: 해제하면 구독을 끊고 늦게 온 조회 결과는 무시한다', async () => {
    const f = fakeNetInfo({ isConnected: false, isInternetReachable: false });
    const c = createConnectivity(f.netInfo);
    const stop = c.start(() => undefined);
    stop();
    await flush();
    expect(f.unsubscribe).toHaveBeenCalled();
    expect(c.isOnline()).toBe(true);
  });
});
