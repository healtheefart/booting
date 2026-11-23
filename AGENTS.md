# AGENTS.md

이 저장소의 규칙, 진행 방식, 문서 지도는 [CLAUDE.md](CLAUDE.md)를 따른다. 먼저 CLAUDE.md를 읽는다.

- CLAUDE.md에서 `@`로 표시한 문서는 자동으로 들어오지 않으니 직접 열어 읽는다: `docs/design-docs/core-beliefs.md`, `docs/product/glossary.md`.
- superpowers 스킬이 없으면 같은 흐름을 손으로 따른다: 설계(`docs/superpowers/specs/`) → 계획(`docs/superpowers/plans/`) → 테스트 먼저 구현 → 검증 → 리뷰.
- Claude 커밋 훅이 없으므로 커밋 전에 `docs/QUALITY.md` 1장의 명령을 직접 실행해서 통과시킨다.
- 단계 계획을 끝내면 `.claude/skills/plan-cascade/SKILL.md` 절차를 손으로 따라 이후 계획을 고친다. 반영 상태는 `node .claude/hooks/plan-cascade.mjs check < /dev/null`로 확인한다(출력이 없으면 끝).
- 답변과 문서는 한국어로 쓴다.
