# 부팅(Booting)

떨어져 사는 가족, 친구, 애인이 그룹(방)에서 짧은 영상 기록 챌린지, 챙겨주기 반복 알림, 채팅을 함께 하는 모바일 앱이다. Expo(React Native, TypeScript) + Supabase로 만들고, iOS와 Android에 동시에 출시한다.

이 파일은 **목차**다. 자세한 내용은 아래 문서에 있다. 작업에 필요한 문서만 골라 읽는다.

## 현재 단계
- **계획 단계다. 사용자가 명시적으로 지시하기 전에는 앱 코드를 쓰지 않는다.** 계획을 승인한 것만으로는 구현을 시작하지 않는다.
- 사용자가 요청하기 전에는 커밋하지 않는다.
- 진행 상황은 `harness/progress.md`에서 확인한다.

## 항상 읽는 문서
모든 세션에 컨텍스트로 자동 포함된다.
- 절대 원칙(어기면 안 되는 것): @docs/design-docs/core-beliefs.md
- 용어(챌린지 타입, day_key, 하루 영상, 챙겨주기 등): @docs/product/glossary.md
- 폴더 구조, 의존 방향, 데이터 흐름: @ARCHITECTURE.md
- 코딩·테스트·커밋 규칙: @docs/conventions.md

## 문서 지도
필요할 때만 골라 읽는다(자동 포함되지 않음).
| 알고 싶은 것 | 문서 |
|---|---|
| 무엇을 왜 만드나, 범위 밖인 것 | `docs/product/PRD.md` |
| 왜 이렇게 결정했나 | `docs/design-docs/decisions/README.md` |
| 보안(RLS, 키, 개인정보) | `docs/SECURITY.md` |
| 품질 게이트, 접근성, 스토어 기준 | `docs/QUALITY.md` |
| 기능별 요구사항, 설계, 작업 | `docs/specs/README.md` |
| 일정, 미룰 순서 | `docs/exec-plans/roadmap.md` |
| 지금 진행 중인 실행 계획 | `docs/exec-plans/README.md`(`docs/exec-plans/active/`) |
| 기술 부채 | `docs/exec-plans/tech-debt.md` |
| DB 스키마(자동 생성) | `docs/generated/README.md` |
| 외부 라이브러리 참고 자료 | `docs/references/README.md` |
| 진행 상황 | `harness/progress.md` |
| 기능 통과 현황(E2E) | `harness/feature_list.json` |

## 세션 시작 절차
구현 단계에 들어간 뒤 모든 작업 세션은 이 순서로 시작한다.
1. 작업 폴더를 확인한다(`pwd`).
2. `harness/progress.md`의 최근 기록과 `git log --oneline -20`을 읽는다.
3. `harness/feature_list.json`에서 `passes: false`인 항목 가운데 `priority`가 가장 낮은 것(빠른 주차)을 고른다. 사용자가 작업을 지정했으면 그것을 따른다.
4. 그 항목의 `spec`이 가리키는 `requirements.md`, `design.md`, `tasks.md`를 읽는다.
5. `harness/init.sh`로 개발 환경을 띄우고, 이미 통과한 항목 가운데 관련된 것을 다시 확인해서 이전 세션이 남긴 문제가 없는지 본다.
6. 그다음에 구현한다. **한 세션에 기능 하나만** 한다.

## 세션 종료 절차
1. 커밋 전에 품질 게이트(`docs/QUALITY.md`)의 명령을 직접 실행해서 통과시킨다.
2. 실제로 E2E 단계를 확인한 항목만 `passes`를 `true`로 바꾼다.
3. 해당 `tasks.md`의 체크박스를 갱신한다.
4. `harness/progress.md` 맨 위에 한 일, 다음 할 일, 막힌 것을 적는다.
5. 코드와 문서가 어긋났으면 같은 작업 안에서 문서를 고친다.

## 절대 규칙
- `feature_list.json`에서는 **`passes` 값만** 바꾼다. 항목을 지우거나, 설명이나 단계를 고치거나, 기준을 낮추지 않는다. 항목이 틀렸다고 생각되면 사용자에게 묻는다.
- 테스트를 지우거나 약하게 만들어서 통과시키지 않는다.
- 품질 게이트 검사를 건너뛰고 커밋하지 않는다(`--no-verify` 금지).
- core-beliefs(위에 포함됨)와 충돌하는 요구가 생기면 구현하기 전에 사용자에게 묻는다.
- 스펙에 없는 기능은 추가하지 않는다. 필요해 보이면 해당 `requirements.md`의 "미정"에 적고 사용자에게 묻는다.
- 새 결정을 내렸으면 ADR을 남긴다(`docs/design-docs/decisions/`).

## 도구
- 코드 리뷰: `/booting-review` 스킬, `code-reviewer` 에이전트(읽기 전용)
- 개발 워크플로 스킬: superpowers 플러그인(`.claude/settings.json`의 `enabledPlugins`). 스킬 지시가 이 파일의 규칙과 충돌하면 이 파일을 따른다.
- TDD: superpowers `test-driven-development` 스킬을 따른다. 테스트 없이 작성해도 되는 예외는 `app/`, `modules/`, `components/`, 타입·설정·문서 파일뿐이다.
- 답변과 문서는 한국어로 쓴다. 코드, 명령어, 경로, 식별자는 원문 그대로 둔다.
