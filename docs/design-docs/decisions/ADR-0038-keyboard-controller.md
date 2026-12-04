# ADR-0038: 키보드 피하기는 react-native-keyboard-controller로 한다

- 상태: 제안(PR 머지로 확정) · 날짜: 2026-12-04 · 이슈: #250

## 맥락
Android 15+(targetSdk 35+)는 화면 끝까지 그리기가 강제라 `adjustResize`여도 키보드가 떠도 창이 줄지 않는다. RN 0.88의 `KeyboardAvoidingView`는 Android에서 전역 레이아웃 때 `getWindowVisibleDisplayFrame`·IME 인셋을 한 번 읽어 `keyboardDidShow`를 낸다. 창이 줄지 않으면 다시 읽을 레이아웃이 없어서, 키보드가 올라오기 시작한 순간 값(IME 높이 0)에 머물고 여백이 0이 된다. 에뮬레이터(API 36)에서 `keyboardDidShow`가 `height: -24`(IME 0 − 내비 막대 24), `screenY`=화면 아래 − 내비 막대로 한 번만 오는 것을 확인했다. 그래서 M6-T13에서 `behavior="padding"`으로 바꿔도 채팅·댓글 입력줄과 입력란이 가려졌다.

## 결정
- `react-native-keyboard-controller`(Expo 58 권장 1.22.7)를 쓴다. 앱 루트를 `KeyboardProvider`로 감싸고, 입력이 있는 화면의 `KeyboardAvoidingView`는 이 라이브러리 것을 `behavior="padding"`·`automaticOffset`으로 두 플랫폼에 같이 쓴다.
- 이 라이브러리는 WindowInsets 애니메이션으로 키보드 높이를 직접 받는다. 필요한 `react-native-reanimated`는 expo-router를 통해 이미 들어와 있다.
- RN `KeyboardAvoidingView`를 다시 쓰지 않도록 `scripts/keyboard-avoiding.test.ts`가 소스로 막는다.

## 고려한 것
- RN `KeyboardAvoidingView` `behavior="padding"`: M6-T13에서 효과 없음.
- `Keyboard` 이벤트 높이로 직접 여백 주기: 같은 이벤트라 키보드가 다 올라온 값을 받지 못한다.
- reanimated `useAnimatedKeyboard`: 새 네이티브 모듈이 필요 없지만 4.x에서 deprecated이고 keyboard-controller로 옮기라고 안내한다.

## 결과
- 새 네이티브 모듈이라 개발 빌드(Android·iOS)를 다시 만들어야 한다. iOS는 Mac 빌드와 실기기에서 확인한다.
- jest에는 네이티브 모듈이 없어 루트 `__mocks__/react-native-keyboard-controller.js`가 라이브러리 모의를 쓴다.
