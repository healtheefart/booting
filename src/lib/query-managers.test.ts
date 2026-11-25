import { wireQueryManagers } from './query-managers';

type Listener<T> = (v: T) => void;

function fakes() {
  let focusSetup: ((handle: Listener<boolean>) => (() => void) | undefined) | null = null;
  let onlineSetup: ((handle: Listener<boolean>) => (() => void) | undefined) | null = null;
  const focusManager = { setEventListener: jest.fn((fn: typeof focusSetup) => void (focusSetup = fn)) };
  const onlineManager = { setEventListener: jest.fn((fn: typeof onlineSetup) => void (onlineSetup = fn)) };
  let appListener: Listener<string> | null = null;
  const removeApp = jest.fn();
  const appState = {
    addEventListener: jest.fn((_t: 'change', fn: Listener<string>) => {
      appListener = fn;
      return { remove: removeApp };
    }),
  };
  let netListener: Listener<{ isConnected: boolean | null; isInternetReachable: boolean | null }> | null = null;
  const removeNet = jest.fn();
  const netInfo = {
    addEventListener: jest.fn((fn: NonNullable<typeof netListener>) => {
      netListener = fn;
      return removeNet;
    }),
  };
  return {
    deps: { focusManager, onlineManager, appState, netInfo },
    focus: () => focusSetup,
    online: () => onlineSetup,
    app: (s: string) => appListener?.(s),
    net: (v: { isConnected: boolean | null; isInternetReachable: boolean | null }) => netListener?.(v),
    removeApp,
    removeNet,
  };
}

describe('wireQueryManagers', () => {
  it('CTAB-R2: 앱이 앞으로 오면(active) 포커스로 알리고, 뒤로 가면 포커스를 끈다', () => {
    const f = fakes();
    wireQueryManagers(f.deps);
    const handle = jest.fn();
    const stop = f.focus()?.(handle);
    f.app('active');
    f.app('background');
    expect(handle.mock.calls).toEqual([[true], [false]]);
    stop?.();
    expect(f.removeApp).toHaveBeenCalled();
  });

  it('CTAB-R2, REC-R14: 네트워크가 끊기면 오프라인, 돌아오면 온라인으로 알린다(모르면 온라인)', () => {
    const f = fakes();
    wireQueryManagers(f.deps);
    const handle = jest.fn();
    const stop = f.online()?.(handle);
    f.net({ isConnected: false, isInternetReachable: null });
    f.net({ isConnected: true, isInternetReachable: true });
    f.net({ isConnected: null, isInternetReachable: null });
    expect(handle.mock.calls).toEqual([[false], [true], [true]]);
    stop?.();
    expect(f.removeNet).toHaveBeenCalled();
  });
});
