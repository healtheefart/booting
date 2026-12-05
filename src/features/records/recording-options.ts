// 녹화 출력 옵션(REC-R3): 1280×720 가로, 약 2Mbps, 오디오 포함, mp4.
// vision-camera를 import하지 않는 순수 값이다. camera.tsx가 useVideoOutput 옵션으로 옮긴다.

export type VideoOutputOptions = {
  resolution: { width: number; height: number };
  targetBitRate: number;
  enableAudio: boolean;
  fileType: 'mp4';
};

export function videoOutputOptions(): VideoOutputOptions {
  return {
    resolution: { width: 1280, height: 720 },
    targetBitRate: 2_000_000,
    enableAudio: true,
    fileType: 'mp4',
  };
}
