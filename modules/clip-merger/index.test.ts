// 네이티브 모듈이 빠진 빌드(autolinking 제외 중)에서도 import가 죽지 않고 합치기만 실패해야 한다.
import { addProgressListener, cancel, merge } from './index';

jest.mock('expo', () => ({
  NativeModule: class {},
  requireOptionalNativeModule: () => null,
}));

describe('clip-merger 네이티브 모듈 없음', () => {
  it('REEL-R8: 네이티브 합치기 모듈이 없으면 E_MERGE_FAILED로 거부', async () => {
    const err = await merge([], { width: 720, height: 1280, outputDir: 'd/', outputName: 'o.mp4' }).catch(
      (e: unknown) => e,
    );
    expect((err as { code?: string }).code).toBe('E_MERGE_FAILED');
  });

  it('MY-R6: 네이티브 모듈이 없으면 cancel은 아무 일도 하지 않음', () => {
    expect(() => cancel()).not.toThrow();
  });

  it('REEL-R5: 네이티브 모듈이 없으면 진행률 구독 해제도 아무 일도 하지 않음', () => {
    const sub = addProgressListener(() => {});
    expect(() => sub.remove()).not.toThrow();
  });
});
