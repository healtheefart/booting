# AGENTS.md

이 저장소의 에이전트 지침 원본은 [CLAUDE.md](CLAUDE.md)다. Codex를 포함한 모든 에이전트는 작업 전에 CLAUDE.md를 읽고, 그 문서 지도, 세션 시작·종료 절차, 절대 규칙을 똑같이 따른다.

요약:
- 계획 단계다. 사용자가 명시적으로 지시하기 전에는 앱 코드를 쓰지 않고, 요청 전에는 커밋하지 않는다.
- `harness/feature_list.json`에서는 `passes` 값만 바꾼다.
- 한 세션에 기능 하나만 하고, 끝나면 `harness/progress.md`를 갱신한다.
- 커밋 전에는 `lint:staged`, `typecheck`, `test`, `test:db`를 직접 실행한다(`docs/QUALITY.md`). 자동으로 검사하는 훅은 없다.
- 답변과 문서는 한국어로 쓴다.
