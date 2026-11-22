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

## 결과
- 훅이 없어 품질 게이트와 TDD는 기계로 강제되지 않는다. core-beliefs 14번과의 관계는 재시작 인터뷰에서 정한다.
- 이전 일정(roadmap)은 `git show legacy-harness:docs/exec-plans/roadmap.md`로 읽고, 새 설계 문서에 옮긴다.
