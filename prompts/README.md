# 프롬프트 변경 기록

부팅 앱에는 서비스 안에서 LLM을 부르는 기능이 없다. 그래서 여기 남기는 프롬프트는 **앱을 만들 때 Claude Code 에이전트에게 준 지시문**이다. 모두 저장소에 실제로 있었던 파일이고, 발췌마다 출처(git 태그나 커밋 해시와 경로)를 붙였다. `git show <출처>`로 원문을 볼 수 있다.

| 파일 | 프롬프트 | v1 → v2 |
|---|---|---|
| [01-작업자-지시.md](01-작업자-지시.md) | 구현을 맡은 에이전트(작업자)에게 주는 지시 | CLAUDE.md의 세션 절차 → `scripts/harness/worker-spec.md` |
| [02-보안-검토.md](02-보안-검토.md) | 보안 검토 에이전트 | `code-reviewer`(+`booting-review` 스킬) → `security-reviewer` |
| [03-조정자.md](03-조정자.md) | 작업자를 띄우고 머지하는 메인 세션(조정자) 스킬 | `/main` 첫 판 → `/main-session` 현재 판 |

## 고른 기준
- 바뀐 폭이 크고, 바꾼 이유가 ADR·커밋 메시지·이슈·계획 문서에 남아 있는 것만 골랐다.
- "결과"에는 저장소와 GitHub에서 셀 수 있는 숫자만 적었다. 세지 못한 것은 "측정 안 함"이라고 적었다.

## 전체 흐름 한눈에
1. **2026-11-10 이전 하네스**(태그 `legacy-harness`): `feature_list.json`, `progress.md`, 세션 시작·종료 절차, 자체 리뷰 스킬·에이전트.
2. **2026-11-23 superpowers 흐름**([ADR-0010](../docs/design-docs/decisions/ADR-0010-superpowers-workflow.md)): 이전 장치를 걷어내고 계획 문서 하나로 진행을 관리했다. 사람이 세션마다 일을 맡겼다.
3. **2026-11-25 자율 진행 하네스**([ADR-0020](../docs/design-docs/decisions/ADR-0020-autonomous-harness.md)): 조정자가 작업자를 띄우고, 정해진 형식의 지시문(spec)과 보고 형식으로 일을 주고받는다. 이 폴더의 v2는 대부분 이 단계에서 나왔다.
