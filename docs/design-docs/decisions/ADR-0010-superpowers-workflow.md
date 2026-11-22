# ADR-0010 하네스 장치를 걷어내고 superpowers 흐름으로 전환

- 상태: 확정 · 날짜: 2026-11-23 · 대체: [ADR-0006](ADR-0006-harness-docs.md)

## 맥락
ADR-0006의 하네스(feature_list.json, progress.md, init.sh, 세션 시작·종료 절차, 기능별 tasks.md, exec-plans, 자체 리뷰 스킬·에이전트, Claude Code 훅)로 앱을 다시 만들기 전에, 개발 흐름을 superpowers 플러그인 하나로 맞추기로 했다.

## 결정
- 하네스 장치를 저장소에서 지운다. 원본은 git 태그 `legacy-harness`에 남긴다.
- 제품 문서는 그대로 둔다: PRD, glossary, core-beliefs, ADR, ARCHITECTURE, conventions, SECURITY, QUALITY, `docs/specs/*/requirements.md`·`design.md`.
- 개발 흐름은 superpowers를 따른다: brainstorming → `docs/superpowers/specs/` 설계 → writing-plans → `docs/superpowers/plans/` → TDD → 검증·리뷰.
- 수락 기준의 원본은 계속 `docs/specs/*/requirements.md`다.

## 이유
- 진행 관리(feature_list, progress, tasks.md)와 superpowers 계획 문서가 같은 일을 두 번 하게 된다.
- 이미 인터뷰로 정한 제품 결정은 그대로 살려야 한다.

## 보완(2026-11-23 재시작 인터뷰)
- **강제:** Claude 커밋 훅 하나를 다시 둔다. `git commit` 직전에 스테이지 파일 lint, `tsc --noEmit`, `jest --findRelatedTests`를 돌리고, `supabase/`가 바뀌었을 때만 `test:db`를 돌린다. TDD 가드나 전체 테스트를 도는 긴 훅은 넣지 않는다. Codex·사람 커밋은 나중에 GitHub CI로 막는다.
- **진행 기록:** 각 구현 계획 문서 맨 아래의 "진행·알게 된 것·결정 기록·막힌 것" 절에 남긴다(OpenAI ExecPlan 방식). 별도 진행 파일은 두지 않는다.
- **자동 포함 문서:** CLAUDE.md가 자동으로 넣는 문서는 core-beliefs와 glossary뿐이다.
- Codex용 `AGENTS.md`는 CLAUDE.md를 가리키는 몇 줄로 다시 둔다.

## 결과
- 이전 일정(roadmap)은 `git show legacy-harness:docs/exec-plans/roadmap.md`로 읽고, 새 설계 문서에 옮긴다.
