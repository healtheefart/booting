# 부팅(Booting)

떨어져 사는 가족, 친구, 애인이 그룹(방)에서 짧은 영상 기록 챌린지, 챙겨주기 반복 알림, 채팅을 함께 하는 모바일 앱이다. Expo(React Native, TypeScript) + Supabase로 만들고, iOS와 Android에 동시에 출시한다.

이 파일은 **목차**다. 자세한 내용은 아래 문서에 있다. 작업에 필요한 문서만 골라 읽는다.

## 현재 단계
- **M1 구현 중이다(2026-11-23 사용자 지시, 브랜치 `m1-core-loop`).** 계획 M1~M5는 모두 썼다. 사용자가 지시한 범위(외부 계정·실기기 없이 검증 가능한 Task) 밖의 구현은 지시를 받고 시작한다. 계획을 승인한 것만으로는 구현을 시작하지 않는다.
- 사용자가 요청하기 전에는 커밋하지 않는다.
- 이전 하네스(feature_list, progress, 세션 절차, 리뷰 스킬·에이전트, 훅)는 걷어냈다. 원본은 git 태그 `legacy-harness`에 있다(`git show legacy-harness:<경로>`). [ADR-0010](docs/design-docs/decisions/ADR-0010-superpowers-workflow.md)

## 항상 읽는 문서
모든 세션에 컨텍스트로 자동 포함된다.
- 절대 원칙(어기면 안 되는 것): @docs/design-docs/core-beliefs.md
- 용어(챌린지 타입, day_key, 하루 영상, 챙겨주기 등): @docs/product/glossary.md

## 문서 지도
필요할 때만 골라 읽는다(자동 포함되지 않음).
| 알고 싶은 것 | 문서 |
|---|---|
| 재시작 설계(진행 방식, 챌린지 탭, 개발 순서 M1~M5) | `docs/superpowers/specs/2026-11-23-booting-design.md` |
| 무엇을 왜 만드나, 범위 밖인 것 | `docs/product/PRD.md` |
| 폴더 구조, 의존 방향, 데이터 흐름(코드 작업 전에 읽기) | `ARCHITECTURE.md` |
| 코딩·테스트·커밋 규칙(코드 작업 전에 읽기) | `docs/conventions.md` |
| 왜 이렇게 결정했나 | `docs/design-docs/decisions/README.md` |
| 보안(RLS, 키, 개인정보) | `docs/SECURITY.md` |
| 품질 게이트, 접근성, 스토어 기준 | `docs/QUALITY.md` |
| 기능별 요구사항(수락 기준), 설계 | `docs/specs/README.md` |
| 그 밖의 설계(superpowers brainstorming 결과) | `docs/superpowers/specs/` |
| 구현 계획(superpowers writing-plans 결과) | `docs/superpowers/plans/` |
| DB 스키마(자동 생성) | `docs/generated/README.md` |
| 외부 라이브러리 참고 자료 | `docs/references/README.md` |

## 세션 시작과 끝
- 새 세션은 `docs/superpowers/plans/`에서 끝나지 않은 계획을 찾아 맨 아래 "진행·알게 된 것·결정 기록·막힌 것" 절과 `git log --oneline -20`부터 읽는다.
- 세션을 끝낼 때는 그 계획의 체크박스와 네 절을 날짜와 함께 짧게 갱신한다. 진행 기록 파일은 따로 두지 않는다.
- 단계(M<n>) 계획을 다 끝내면 헤더를 `**상태:** 완료`로 바꾸고, `plan-cascade` 스킬(`.claude/skills/plan-cascade/`)로 이후 계획을 고친 뒤 다음 단계로 간다. 반영 전에는 훅이 이후 계획 체크와 코드 쓰기를 막는다. [ADR-0012](docs/design-docs/decisions/ADR-0012-plan-cascade.md)

## 작업 흐름 (superpowers)
1. 새 기능·변경은 `superpowers:brainstorming`으로 시작한다. 이미 문서에 정해진 것은 다시 묻지 않는다.
2. 설계는 `docs/superpowers/specs/YYYY-MM-DD-<주제>-design.md`에 쓰고 사용자 승인을 받는다. 세부 수락 기준은 `docs/specs/*/requirements.md`를 원본으로 삼는다.
3. 구현 계획은 `superpowers:writing-plans`로 `docs/superpowers/plans/`에 쓴다. 단계(M1~M5)마다 하나씩 쓰고, 맨 아래에 위의 네 절을 둔다. **사용자가 구현을 지시하기 전에는 여기서 멈춘다.**
4. 구현은 `superpowers:test-driven-development`, 끝나면 `superpowers:verification-before-completion`과 `superpowers:requesting-code-review`를 거친다.
5. 커밋하면 Claude 커밋 훅이 품질 게이트(`docs/QUALITY.md`)를 돌린다. 훅이 없는 환경(Codex 등)에서는 같은 명령을 직접 실행한다. 코드와 문서가 어긋났으면 같은 작업 안에서 문서를 고친다.

## 절대 규칙
- 수락 기준을 지우거나 낮추지 않는다. 기준이 틀렸다고 생각되면 사용자에게 묻는다.
- 테스트를 지우거나 약하게 만들어서 통과시키지 않는다.
- 품질 게이트 검사를 건너뛰고 커밋하지 않는다(`--no-verify` 금지).
- core-beliefs(위에 포함됨)와 충돌하는 요구가 생기면 구현하기 전에 사용자에게 묻는다.
- 스펙에 없는 기능은 추가하지 않는다. 필요해 보이면 해당 `requirements.md`의 "미정"에 적고 사용자에게 묻는다.
- 새 결정을 내렸으면 ADR을 남긴다(`docs/design-docs/decisions/`).

## 도구
- 코드 리뷰: superpowers `requesting-code-review` 스킬. 기준은 `docs/SECURITY.md`, `docs/QUALITY.md`, core-beliefs.
- 개발 워크플로 스킬: superpowers 플러그인(`.claude/settings.json`의 `enabledPlugins`). 스킬 지시가 이 파일의 규칙과 충돌하면 이 파일을 따른다.
- TDD: superpowers `test-driven-development` 스킬을 따른다. 테스트 없이 작성해도 되는 예외는 `app/`, `modules/`, `components/`, 타입·설정·문서 파일뿐이다.
- 답변과 문서는 한국어로 쓴다. 코드, 명령어, 경로, 식별자는 원문 그대로 둔다.
