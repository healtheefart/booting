// 재생 중 오류(서명 URL 만료 403 등)는 클립마다 한 번만 URL을 다시 받아 재시도하고, 또 실패하면 건너뛴다(REEL-R10, R13).
export function createRetryOnce(): { onError(index: number): 'resign' | 'skip'; reset(): void } {
  const retried = new Set<number>();
  return {
    onError(index) {
      if (retried.has(index)) return 'skip';
      retried.add(index);
      return 'resign';
    },
    reset() {
      retried.clear();
    },
  };
}
