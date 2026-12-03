# ADR-0003 하루 영상은 기기 안 자체 네이티브 모듈로 합치기

- 상태: 확정 · 날짜: 2026-11-10 · 출력 크기와 새김은 [ADR-0036](ADR-0036-landscape-3s-caption-burn.md)가 바꿈(1280×720, 글자판 새김)

## 맥락
하루 영상을 mp4 하나로 저장하거나 공유해야 한다. 서버에서 영상을 처리하면 비용이 든다.

## 결정
- 앱 안에서는 합치지 않고 `expo-video` 플레이어 2개를 번갈아 쓰며 끊김 없이 이어 재생한다.
- 저장이나 공유를 할 때만 자체 Expo 네이티브 모듈 `modules/clip-merger`로 기기에서 합친다.
  - iOS: AVMutableComposition + AVAssetExportSession
  - Android: Media3 Transformer의 Composition
- 출력은 720x1280 mp4이고 오디오를 포함한다.

## 이유
- 서버 비용이 들지 않는다.
- OS 기본 API라서 추가 라이선스나 바이너리 크기 부담이 없다.

## 대안
- `ffmpeg-kit`: 지원이 종료되어 쓰지 않는다.
- 서버 처리: 비용과 지연이 생긴다.

## 결과
iOS와 Android 구현을 따로 유지하고, 두 플랫폼에서 각각 실기기 테스트가 필요하다. 입력값 텍스트를 영상에 새기는 기능은 2차로 미룬다.
