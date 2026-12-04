import { videoOutputOptions } from './recording-options';

describe('videoOutputOptions', () => {
  it('REC-R3: 녹화 옵션은 1280x720, 비트레이트 약 2Mbps', () => {
    const o = videoOutputOptions();
    expect(o.resolution).toEqual({ width: 1280, height: 720 });
    expect(o.resolution.width).toBeGreaterThan(o.resolution.height); // 가로
    expect(o.targetBitRate).toBe(2_000_000);
    expect(o.enableAudio).toBe(true);
    expect(o.fileType).toBe('mp4');
  });
});
