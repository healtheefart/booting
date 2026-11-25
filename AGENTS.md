# AGENTS.md

이 저장소의 규칙, 진행 방식, 문서 지도는 [CLAUDE.md](CLAUDE.md)를 따른다. 먼저 CLAUDE.md를 읽는다.

- CLAUDE.md에서 `@`로 표시한 문서는 자동으로 들어오지 않으니 직접 열어 읽는다: `docs/design-docs/core-beliefs.md`, `docs/product/glossary.md`.
- superpowers 스킬이 없으면 같은 흐름을 손으로 따른다: 설계(`docs/superpowers/specs/`) → 계획(`docs/superpowers/plans/`) → 테스트 먼저 구현 → 검증 → 리뷰.
- Claude 커밋 훅이 없으므로 커밋 전에 `npm run verify`를 직접 실행해서 모두 통과시킨 뒤에만 커밋한다(`docs/QUALITY.md` 1장). CI가 같은 검사를 다시 돈다.
- 자율 작업자(`/main-session`이 띄우는 Orca 작업자)는 Claude만 쓴다. 머지·push 차단이 Claude 권한과 훅에 있어 Codex에는 차단 장치가 없기 때문이다. Codex는 사람이 직접 연 일반 세션에서만 쓴다([ADR-0020](docs/design-docs/decisions/ADR-0020-autonomous-harness.md)).
- `scripts/harness/merge.mjs`를 실행하지 않는다. main에 직접 push하거나 PR을 머지하지 않는다(머지는 조정자와 사람의 몫).
- 하네스 파일(`.claude/`, `scripts/harness/`, `.github/`, `CLAUDE.md`, `AGENTS.md`)은 사용자가 요청할 때만 고친다.
- 단계 계획을 끝내면 `.claude/skills/plan-cascade/SKILL.md` 절차를 손으로 따라 이후 계획을 고친다. 반영 상태는 `node .claude/hooks/plan-cascade.mjs check < /dev/null`로 확인한다(출력이 없으면 끝).
- 답변과 문서는 한국어로 쓴다.
