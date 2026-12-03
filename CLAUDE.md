# 부팅(Booting)

떨어져 사는 가족, 친구, 애인이 그룹(방)에서 짧은 영상 기록 챌린지, 챌린지 알림, 쪽지(글로 묻고 짧은 영상으로 답하기), 채팅을 함께 하는 모바일 앱이다. Expo(React Native, TypeScript) + Supabase로 만들고, iOS와 Android에 동시에 출시한다.

이 파일은 **목차**다. 자세한 내용은 아래 문서에 있다. 작업에 필요한 문서만 골라 읽는다.

## 자율 진행
승인된 계획(M1~M5)은 조정자가 Orca 작업자로 진행한다. 진행 상태는 이 파일에 적지 않는다(`/todo`가 보여 준다). [ADR-0020](docs/design-docs/decisions/ADR-0020-autonomous-harness.md), 설계 `docs/superpowers/specs/2026-11-25-autonomous-harness-design.md`
- **`/main-session`**: 이 명령을 입력한 세션만 조정자(메인 세션)가 된다. 저장소 루트(main 체크아웃)에서 연다. 조정자는 직접 구현하지 않고 작업자·결정·버그 세션을 띄우고, 보고를 판정하고, 머지하고, 한두 줄로 알린다(`.claude/skills/main-session/`).
- **`/todo`**: 상황판(`scripts/harness/status-board.mjs`)을 그대로 보여 준다. 어느 세션에서나 쓴다.
- **`버그: <증상>`**: 메인 세션에 이렇게 쓰면 조정자가 직접 조사하지 않고 버그 세션을 띄운다(`bug-triage` 스킬).
- **진행 범위**: `/main-session`은 승인된 계획의 `ready` Task와 후속·버그 이슈를 진행한다. 계획을 새로 쓰거나 범위를 넓히는 것은 여전히 사용자 지시가 필요하다.
- **작업자 판정 범위**: 작업자가 직접 정해도 되는 것은 계획 결함(오타·경로·이름·테스트 이름)뿐이다. 동작·문구·데이터·보관 기간·보안 경계를 바꾸는 판단은 결정 요청으로 올리고 그 Task만 멈춘다. superpowers 스킬의 "알아서 판정하라"보다 이 규칙이 먼저다. 범위 밖 결함은 고치지 않고 `followup` 스킬로 이슈를 만든다. 이 파일에서 "사용자에게 묻는다"는 작업자에게는 결정 요청(`ask`)을 보낸다는 뜻이다.
- **사람에게 올리는 것(멈추는 조건)** — 머지하지 않고 결정 세션으로 올리며, 그 일과 그 일에 의존하는 일만 멈춘다.
  1. 수락 기준(`requirements.md`), core-beliefs, PRD, SECURITY·QUALITY를 바꿔야 할 때
  2. 스펙에 없는 동작, 화면 문구, 데이터 보관 기간을 정해야 할 때
  3. 보안 경계 변경: risk-scan 탐지, security-reviewer의 "사람이 결정할 것", `미룸` 판정, `(값 확인 필요)` 정책 값
  4. 돈·계정·법적 동의: 유료 서비스, 약관 동의, 스토어 제출
  5. 사람만 할 수 있는 일: 실기기 확인, 로그인, Mac 빌드(계획의 `[HUMAN-GATE: …]`)
  6. 막힘: 리뷰 치명 지적이 두 번 고쳐도 남거나, CI가 같은 이유로 세 번 실패
  7. 하네스 자체를 바꾸는 PR
- **커밋·머지**: 작업자는 자기 브랜치(`m<N>/<slug>`, `fix/<번호>-<slug>`)에 Task마다 커밋하고 push해 PR을 만든다. 일반 세션(작업자가 아닌 세션)은 사용자가 요청하기 전에는 커밋하지 않는다. main 머지는 조정자가 `scripts/harness/merge.mjs`로만 한다. 하네스(`.claude/`, `scripts/harness/`, `.github/`, `CLAUDE.md`, `AGENTS.md` 등)를 바꾸는 PR은 사람이 직접 머지하고, 원칙·기준 문서, 설계 문서(`docs/superpowers/specs/`), 품질 설정을 바꾸는 PR은 사람이 머지하거나 `pr-review` 결정 세션에서 사람이 승인한 뒤 머지한다.
- **이슈**: 남은 사람 일(게이트), 미룬 결정, 후속 결함, 버그는 모두 GitHub 이슈로 남긴다(`scripts/harness/issues.mjs`). 계획 "막힌 것 / 물을 것"에는 이슈 번호만 적는다.

## 항상 읽는 문서
모든 세션에 컨텍스트로 자동 포함된다.
- 절대 원칙(어기면 안 되는 것): @docs/design-docs/core-beliefs.md
- 용어(챌린지 타입, day_key, 하루 영상, 쪽지 등): @docs/product/glossary.md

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
- 새 세션은 `/todo`로 상황을 본다. 일할 계획이 정해졌으면 그 계획(`docs/superpowers/plans/`) 맨 아래 "진행·알게 된 것·결정 기록·막힌 것" 절과 `git log --oneline -20`부터 읽는다.
- 세션을 끝낼 때는 그 계획의 체크박스와 네 절을 날짜와 함께 짧게 갱신한다. 진행 기록 파일은 따로 두지 않는다.
- 계획 머리의 `**Depends on:**`(시작하려면 머지돼 있어야 하는 단계·Task)와 Task·Step 줄의 `[HUMAN-GATE: device|account|mac|legal|money]`(사람 몫)는 `plan-status`·`gate-check`가 읽는 표시다. 형식을 지킨다.
- 단계 작업자는 시작할 때 `plan-cascade` 스킬 in 모드로 앞서 머지된 PR과 `fix-in:M<N>` 이슈를 자기 계획에 반영한다. 단계(M<n>) 계획을 다 끝내면 헤더를 `**상태:** 완료`로 바꾸고 같은 스킬로 이후 계획을 고친다. 훅(`plan-cascade.mjs check`)은 SessionStart와 계획 파일 편집 뒤에 반영할 것을 알리기만 하고 막지 않는다. [ADR-0012](docs/design-docs/decisions/ADR-0012-plan-cascade.md)(차단은 [ADR-0020](docs/design-docs/decisions/ADR-0020-autonomous-harness.md)에서 없앰)

## 작업 흐름 (superpowers)
1. 새 기능·변경은 `superpowers:brainstorming`으로 시작한다. 이미 문서에 정해진 것은 다시 묻지 않는다.
2. 설계는 `docs/superpowers/specs/YYYY-MM-DD-<주제>-design.md`에 쓰고 사용자 승인을 받는다. 세부 수락 기준은 `docs/specs/*/requirements.md`를 원본으로 삼는다.
3. 구현 계획은 `superpowers:writing-plans`로 `docs/superpowers/plans/`에 쓴다. 단계(M1~M5)마다 하나씩 쓰고, 맨 아래에 위의 네 절을 둔다. **사용자가 계획을 승인하기 전에는 여기서 멈춘다.** 승인된 계획은 `/main-session`이 진행한다(위 "자율 진행").
4. 구현은 `superpowers:test-driven-development`, 보안은 `plan-security` 스킬(구현 전 review, 구현 후 report), 끝나면 `superpowers:verification-before-completion`과 `superpowers:requesting-code-review`를 거친다.
5. 커밋하면 Claude 커밋 훅이 품질 게이트(`npm run verify -- --fast --staged`, `docs/QUALITY.md` 1장)를 돌린다. PR 전에는 `npm run verify` 전체를 통과시킨다. 훅이 없는 환경(Codex 등)에서는 같은 명령을 직접 실행한다. 코드와 문서가 어긋났으면 같은 작업 안에서 문서를 고친다.

## 절대 규칙
- 수락 기준을 지우거나 낮추지 않는다. 기준이 틀렸다고 생각되면 사용자에게 묻는다.
- 테스트를 지우거나 약하게 만들어서 통과시키지 않는다.
- 품질 게이트 검사를 건너뛰고 커밋하지 않는다(`--no-verify` 금지).
- core-beliefs(위에 포함됨)와 충돌하는 요구가 생기면 구현하기 전에 사용자에게 묻는다.
- 스펙에 없는 기능은 추가하지 않는다. 필요해 보이면 해당 `requirements.md`의 "미정"에 적고 사용자에게 묻는다.
- 새 결정을 내렸으면 ADR을 남긴다(`docs/design-docs/decisions/`).

## 도구
- 코드 리뷰: superpowers `requesting-code-review` 스킬. 기준은 `docs/SECURITY.md`, `docs/QUALITY.md`, core-beliefs.
- 보안 검토: `security-reviewer` 에이전트(`.claude/agents/`, 읽기 전용)를 `plan-security` 스킬로 부른다.
- 품질 게이트: `npm run verify`(전체: lint, typecheck, jest·커버리지, test:db, 하네스 테스트, security-gate, gate-check, risk-scan, 테스트 없는 코드 변경). 커밋 훅은 `--fast --staged`. 하네스 스크립트는 `scripts/harness/`, 테스트는 `npm run test:harness`.
- 이전 하네스(feature_list, progress, 세션 절차, 리뷰 스킬·에이전트, 훅)의 원본은 git 태그 `legacy-harness`에 있다(`git show legacy-harness:<경로>`). [ADR-0010](docs/design-docs/decisions/ADR-0010-superpowers-workflow.md)
- 개발 워크플로 스킬: superpowers 플러그인(`.claude/settings.json`의 `enabledPlugins`). 스킬 지시가 이 파일의 규칙과 충돌하면 이 파일을 따른다.
- TDD: superpowers `test-driven-development` 스킬을 따른다. 테스트 없이 작성해도 되는 예외는 `app/`, `modules/`, `components/`, 타입·설정·문서 파일뿐이다.
- 답변과 문서는 한국어로 쓴다. 코드, 명령어, 경로, 식별자는 원문 그대로 둔다.
