# clip-merger

하루 영상을 기기 안에서 mp4 하나로 합치는 Expo 네이티브 모듈이다(ADR-0003, REEL-R5).

## API

- `merge(uris, { width: 720, height: 1280, outputDir, outputName }): Promise<{ uri }>` — 클립을 순서대로 이어 붙인다. 한 번에 하나만 돈다.
  - 해상도·방향이 다른 클립은 비율을 지켜 720×1280 안에 맞추고 남는 곳은 검은 여백으로 둔다(iOS `fitTransform`, Android `LAYOUT_SCALE_TO_FIT`).
  - 오디오가 없는 클립은 무음으로 채운다(iOS 빈 시간 범위, Android 강제 오디오 트랙). iOS는 모든 클립에 오디오가 없으면 오디오 트랙을 뺀다.
  - 거부 코드: `E_MERGE_FAILED`(실패·이미 합치는 중), `E_NO_SPACE`(저장 공간 부족), `E_CANCELED`(`cancel()`로 멈춤).
- `cancel(): void` — 진행 중인 합치기를 멈추고 만들던 파일을 지운다. 합치는 중이 아니면 아무것도 하지 않는다.
- `addProgressListener(listener)` — 이벤트 `onProgress({ progress })`(0~1, 약 0.1초 간격). 다 쓰면 `remove()`한다.

앱 쪽 연결은 `src/features/reel/merge/native-deps.ts`(`createNativeMergeDeps`)가 한다.

## 지금은 자동 연결에서 빠져 있다

이 모듈은 아직 한 번도 네이티브로 빌드해 보지 않았다. 다른 단계의 기기 빌드가 이 모듈 때문에 깨지지 않도록, 실기기 확인(M4 계획 Task 1 Step 2~3, Task 8 Step 2)을 통과할 때까지 Expo 자동 연결에서 뺀다.

설정 위치는 저장소 루트 `package.json`이다.

```json
"expo": { "autolinking": { "exclude": ["clip-merger"] } }
```

이 모듈을 import하는 곳은 `native-deps.ts`뿐이고, 앱 화면은 아직 `native-deps.ts`를 import하지 않는다(연결은 M4 Task 9). 네이티브 모듈이 빌드에 없어도 import는 죽지 않는다(`requireOptionalNativeModule`). 이때 `merge`는 `E_MERGE_FAILED`로 거부하고, `cancel`과 진행률 구독 해제는 아무 일도 하지 않는다.

## 다시 켜는 방법

1. `package.json`의 `expo.autolinking.exclude`에서 `"clip-merger"`를 지운다(목록이 비면 `expo` 키째 지워도 된다).
2. `npx expo-modules-autolinking resolve --platform android`와 `--platform apple` 결과에 `clip-merger`가 나오는지 본다.
3. `npx expo prebuild --clean` 뒤 개발 빌드를 다시 만든다.
