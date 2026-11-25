# clip-merger

하루 영상을 기기 안에서 mp4 하나로 합치는 Expo 네이티브 모듈이다(ADR-0003, REEL-R5).

## 지금은 자동 연결에서 빠져 있다

이 모듈은 아직 한 번도 네이티브로 빌드해 보지 않았다. 다른 단계의 기기 빌드가 이 모듈 때문에 깨지지 않도록, 실기기 확인(M4 계획 Task 1 Step 2~3)을 통과할 때까지 Expo 자동 연결에서 뺀다.

설정 위치는 저장소 루트 `package.json`이다.

```json
"expo": { "autolinking": { "exclude": ["clip-merger"] } }
```

앱 코드는 아직 이 모듈을 import하지 않는다. 빠져 있는 동안 import하면 `requireNativeModule('ClipMerger')`가 실패한다.

## 다시 켜는 방법

1. `package.json`의 `expo.autolinking.exclude`에서 `"clip-merger"`를 지운다(목록이 비면 `expo` 키째 지워도 된다).
2. `npx expo-modules-autolinking resolve --platform android`와 `--platform apple` 결과에 `clip-merger`가 나오는지 본다.
3. `npx expo prebuild --clean` 뒤 개발 빌드를 다시 만든다.
