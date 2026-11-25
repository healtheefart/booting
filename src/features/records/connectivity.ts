// 네트워크 상태(REC-R14). 대기열의 `isOnline()`은 동기 함수라서 마지막으로 안 상태를 들고 있는다.
// 아직 모르면(null) 온라인으로 보고 시도한다. 오프라인 때문에 실패한 시도는 대기열이 횟수를 세지 않는다.

export type NetState = { isConnected: boolean | null | undefined; isInternetReachable: boolean | null | undefined };

/** `@react-native-community/netinfo`에서 쓰는 부분 */
export type NetInfoLike = {
  fetch(): Promise<NetState>;
  addEventListener(listener: (state: NetState) => void): () => void;
};

export const isOnlineState = (s: NetState): boolean => s.isConnected !== false && s.isInternetReachable !== false;

export type Connectivity = {
  isOnline(): boolean;
  /** 구독을 시작한다. 오프라인에서 온라인으로 돌아올 때 `onRecovered`를 부른다. 해제 함수를 돌려준다. */
  start(onRecovered: () => void): () => void;
};

export function createConnectivity(netInfo: NetInfoLike): Connectivity {
  let online = true;
  return {
    isOnline: () => online,
    start(onRecovered) {
      let active = true;
      const unsubscribe = netInfo.addEventListener((s) => {
        const was = online;
        online = isOnlineState(s);
        if (!was && online) onRecovered();
      });
      void netInfo.fetch().then((s) => {
        if (active) online = isOnlineState(s);
      });
      return () => {
        active = false;
        unsubscribe();
      };
    },
  };
}
