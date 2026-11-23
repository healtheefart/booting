# ADR-0016: 앱 식별자는 app.booting

- 상태: 확정
- 날짜: 2026-11-23

## 맥락
iOS 번들 id와 Android 패키지 이름은 스토어에 한 번 등록하면 바꿀 수 없다. M1에서는 임시로 `app.booting`을 넣어 두었다.

## 결정
iOS `bundleIdentifier`와 Android `package`를 모두 `app.booting`으로 확정한다(`app.json`).

## 이유
사용자 결정(2026-11-23).

## 결과
- 스토어 등록(M2 시험 배포, M5 출시)과 카카오·구글·Apple 로그인 설정에 이 값을 쓴다.
- 바꾸려면 스토어에 새 앱으로 등록해야 한다.
