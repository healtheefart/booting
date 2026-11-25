import { createRetryOnce } from './retry-once';

describe('createRetryOnce', () => {
  it('REEL-R13: 클립마다 첫 오류는 재발급, 두 번째부터는 건너뛴다', () => {
    const r = createRetryOnce();
    expect(r.onError(0)).toBe('resign');
    expect(r.onError(0)).toBe('skip');
    expect(r.onError(1)).toBe('resign');
  });

  it('REEL-R13: 다시 보기(reset)하면 다시 한 번 재발급한다', () => {
    const r = createRetryOnce();
    r.onError(0);
    r.reset();
    expect(r.onError(0)).toBe('resign');
  });
});
