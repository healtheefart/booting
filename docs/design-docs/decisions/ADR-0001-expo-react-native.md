# ADR-0001 앱 프레임워크로 Expo(React Native) 사용

- 상태: 확정 · 날짜: 2026-11-10

## 맥락
혼자서 1~2개월 안에 iOS와 Android를 동시에 출시해야 한다. Claude Code와 Codex로 개발한다.

## 결정
React Native + Expo(SDK 최신, dev client), TypeScript, Expo Router를 쓴다. 빌드와 배포는 EAS Build/Submit/Update로 한다.

## 이유
- 코드 하나로 두 플랫폼을 만든다.
- AI 도구가 가장 잘 다루는 스택이다.
- dev client로 vision-camera 같은 네이티브 라이브러리와 자체 네이티브 모듈을 쓸 수 있다.
- EAS Update로 심사 없이 JS 핫픽스를 낼 수 있다.

## 대안
- Flutter: AI 도구 지원과 생태계에서 열세.
- 네이티브 두 벌: 일정 안에 불가능.

## 결과
Expo Go는 쓸 수 없고 dev client 빌드가 필요하다. 네이티브 모듈(`clip-merger`)은 Swift와 Kotlin을 직접 관리해야 한다.
