# ADR-0006 하네스 엔지니어링 문서 구조

- 상태: 대체됨(ADR-0010) · 날짜: 2026-11-10

## 맥락
개발은 대부분 AI 에이전트(Claude Code, Codex)가 한다. 에이전트는 세션마다 기억이 없어서, 무엇을 만드는지, 어디까지 했는지, 어떤 규칙을 지켜야 하는지를 저장소에서 읽어야 한다.

## 결정
세 가지 방식을 합친다.
1. **OpenAI "Harness engineering"**: 루트의 짧은 목차(`CLAUDE.md`/`AGENTS.md`)가 구조화된 `docs/`로 안내한다. 실행 계획을 저장소에 둔다. 규칙은 lint와 테스트로 강제한다.
2. **Anthropic "Effective harnesses for long-running agents"**: `harness/feature_list.json`(`passes`만 변경), `harness/progress.md`, `harness/init.sh`를 둔다. 세션 시작 절차를 정하고, 한 세션에 기능 하나만 한다.
3. **스펙 주도 개발(Spec Kit, Kiro)**: 기능마다 `requirements.md`(EARS 수락 기준), `design.md`, `tasks.md`를 둔다. 전체 원칙은 `core-beliefs.md`에 둔다.

## 이유
- 큰 지침 파일 하나는 금방 낡고, 컨텍스트를 낭비한다. 목차와 필요한 문서만 읽는 구조가 낫다.
- 진행 상태를 JSON으로 두면 에이전트가 기준을 몰래 바꾸기 어렵다.
- 수락 기준 ID로 스펙, 작업, E2E 항목을 서로 연결할 수 있다.

## 결과
- 코드를 바꾸면 관련 문서도 같은 작업에서 고쳐야 한다.
- 출처: https://openai.com/index/harness-engineering/ · https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents · https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html
