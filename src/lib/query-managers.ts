// TanStack Query가 앱이 앞으로 올 때(AppState) 다시 읽고, 네트워크가 돌아오면 다시 시도하게 잇는다.
// React Native에는 브라우저의 focus·online 이벤트가 없어서 직접 이어 줘야 한다. 폴링은 하지 않는다(core-beliefs 10).

type SetupFn = (handle: (value: boolean) => void) => (() => void) | undefined;

export type QueryManagerDeps = {
  focusManager: { setEventListener(setup: SetupFn): void };
  onlineManager: { setEventListener(setup: SetupFn): void };
  appState: { addEventListener(type: 'change', fn: (state: string) => void): { remove(): void } };
  netInfo: {
    addEventListener(
      fn: (state: { isConnected: boolean | null; isInternetReachable: boolean | null }) => void,
    ): () => void;
  };
};

/** 앱 시작 때 한 번 부른다. */
export function wireQueryManagers(deps: QueryManagerDeps): void {
  deps.focusManager.setEventListener((handleFocus) => {
    const sub = deps.appState.addEventListener('change', (state) => handleFocus(state === 'active'));
    return () => sub.remove();
  });
  deps.onlineManager.setEventListener((setOnline) =>
    // 모르면(null) 온라인으로 본다(업로드 대기열 connectivity와 같은 규칙).
    deps.netInfo.addEventListener((s) => setOnline(s.isConnected !== false && s.isInternetReachable !== false)),
  );
}
