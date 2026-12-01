# ADR-0020 자율 진행 하네스(Orca 지휘, 자동 머지, 이슈 한 목록)

- 상태: 제안 — 하네스 PR(`harness/autonomous`) 머지로 확정 · 날짜: 2026-11-25 · 대체: [ADR-0012](ADR-0012-plan-cascade.md)의 코드 쓰기 차단(gate·gate-shell)
- 설계: `docs/superpowers/specs/2026-11-25-autonomous-harness-design.md` · 계획: `docs/superpowers/plans/2026-11-25-autonomous-harness.md`

## 맥락
사용자가 세션마다 일을 맡겨야 진행됐고, 질문이 계획 5개와 워크트리 여러 곳에 흩어졌다. 질문이 구현 용어로 와서 무엇을 정해야 하는지 알기 어려웠고, 실행 스킬의 "알아서 판정하라"와 CLAUDE.md의 "스펙에 없으면 묻는다"가 부딪혀 실행자가 문구·수락 기준을 혼자 고친 적이 있다. "나중에 정하자"는 것과 작업 중 찾은 결함은 계획 문서와 메모리에만 남았다. 사용자는 알아서 진행되고 사람이 꼭 정해야 할 것만 보고되기를, 코드 품질과 보안은 CI와 보안 가이드로 지켜지기를 원했다(설계 1장).

GitHub 비공개 저장소 무료 플랜이라 브랜치 보호(서버 쪽 머지 차단)를 쓸 수 없다(403 확인). 머지 조건은 로컬 스크립트, Claude 권한 deny, 훅으로 강제해야 한다.

## 결정
1. **Orca 지휘.** 사용자가 `/main`을 입력한 세션만 조정자(메인 세션)다. 조정자는 Orca Run(objective `부팅 자율 진행: YYYY-MM-DD`)을 만들거나 이어받고, `plan-status`가 계산한 `ready` 단계마다 작업자(단계 하나 = 작업자 하나 = PR 하나, 동시 상한 3)를 띄운다. **[ADR-0030](ADR-0030-task-unit-workers-context-budget.md)로 바뀜:** 작업자 하나 = Task 하나, 파일이 겹치지 않으면 같은 단계 병렬, 문맥 25%에서 교대. 조정자는 직접 구현하지 않는다. 이어받을 대상은 이 objective 형식의 Run뿐이다(시험 Run 제외).
2. **Claude만 작업자.** 머지·push 차단이 Claude 권한 deny와 훅에 있어 Codex 작업자에게는 차단 장치가 없다. Codex는 사람이 연 일반 세션에서만 쓰고 커밋 전에 `npm run verify`를 직접 돈다(AGENTS.md).
3. **허용 목록 권한(사용자 결정 2026-11-25).** 작업자는 `bypassPermissions`로 띄우지 않는다. allow·deny 목록은 `.claude/settings.json`(Bash·PowerShell 같은 목록). main 직접 push(`origin main`, `HEAD:main`, `:main`, `:refs/heads/main`, `* main`), force push, `gh pr merge`, `gh api`, `gh repo`는 deny. 외부 계정에 닿는 `supabase`·`eas`는 allow에 넣지 않는다. 반복해서 권한 확인에 멈추는 명령은 GitHub 이슈 하나(제목 `[하네스] allow 추가 후보`, 라벨 `harness-allow`)에 코멘트로 모았다가 하네스 변경으로 반영한다.
4. **자동 머지 정책: "코드도 자동, 위험·하네스·기준 문서는 사람".** `scripts/harness/merge.mjs`만 머지한다(조정자만, 저장소 루트에서, 로컬 main = `origin/main`이고 `scripts/harness/`에 커밋 안 된 변경이 없을 때). 조건은 PR 상태, CI 전부 통과, `mergeStateStatus` CLEAN, head SHA와 같은 조정자 판정 코멘트, `needs-human` 없음, `## 사람 확인 필요` = `없음`, 보안 절 `미룸` 0건, 거부 목록 경로 없음. 판정 로직은 merge.mjs 한 파일에 둔다(다른 하네스 파일 import 금지).
5. **거부 목록(설계 7.3보다 넓힘).** 하네스(`scripts/harness/**`, 모든 위치의 `.claude/`·`CLAUDE.md`·`AGENTS.md`(`.local`·`.override` 포함), `.github/**`, `.codex/`, `.mcp.json`)는 `--human-approved`로도 머지하지 않고 사람이 직접 머지한다. 원칙·기준 문서, 설계 문서, **품질 설정**(jest·eslint·tsconfig·`.gitattributes`·lint-staged·prettier·babel 설정 파일과 `package.json`의 `scripts`·`lint-staged` 키)은 `pr-review` 결정 세션의 사람 승인(`사람 승인(<sha>)` 코멘트)이 있을 때만 머지한다. 심볼릭 링크(120000)·gitlink(160000)는 거부한다. 품질 설정을 넣은 것은 "기준을 약하게 바꾼 변경이 자동으로 들어가는" 빈틈 때문이다. 의존성 버전만 바뀐 `package.json`은 자동 머지 대상으로 둔다.
6. **판정 코멘트 위조 차단.** 조정자와 작업자가 같은 gh 계정이라 작성자로는 구별할 수 없다. `guard-harness` 훅이 작업자 세션(cwd가 저장소 루트가 아님)의 `gh pr comment`·`gh issue comment`·`gh pr edit`·`gh pr review`에 `조정자 판정`·`사람 승인` 문자열이 있거나 `gh pr comment`가 `--body-file`/`-F`를 쓰면 막는다. 같은 훅이 작업자 세션의 하네스 파일 쓰기, `merge.mjs` 실행, `gh pr merge`·`gh api`를 막는다.
7. **guard 훅 등록 시점.** `guard-harness`의 PreToolUse 등록은 하네스 PR의 마지막 커밋에 넣는다. 하네스를 만드는 세션 자체가 워크트리라서, 먼저 등록하면 그 세션이 작업자로 판정돼 이후 하네스 작업이 막히기 때문이다.
8. **결정 세션.** 결정은 메인 세션 대화가 아니라 항상 새 결정 세션(`답 필요: 결정: <ID>` 탭)에서 한다. 첫 화면에 보고서 링크(Artifact)를 두고, 쉬운 말로 이유·선택지·권장을 보인다. 결정 세션은 코드·문서를 고치지 않는다. 종류는 `gate`, `design`, `escalation`, `pr-review`, `deferred`. 작업자의 권한 확인 창만 예외로 그 작업자 탭에서 답한다. 설계(`--worktree current`)와 달리 결정 세션은 `--worktree new-child --keep-open`으로 띄운다(조정자 worktree를 같이 쓰지 않게). 결정 세션은 코드·문서를 고치지 않으므로 그 worktree는 비어 있다.
9. **작업자 판정 범위.** 작업자가 직접 정하는 것은 계획 결함(오타·경로·이름·테스트 이름)뿐이다. 동작·문구·데이터·보관 기간·보안 경계는 결정 요청으로 올리고 그 Task만 멈춘다. superpowers "Rulings, not stalls"보다 우선한다. 사람에게 올리는 조건은 설계 10장의 7개다(CLAUDE.md "자율 진행").
10. **이슈 4종.** 남은 사람 일(게이트, `human-gate`), 미룬 결정(`decision-deferred`), 후속 결함(`follow-up`, `fix-in:M<N>`/`fix-in:none`), 버그(`bug`)를 모두 GitHub 이슈로 남긴다. 본문 첫 줄 `<!-- harness-id: <ID> -->`로 같은 ID를 찾아 재사용한다. 만드는 곳은 정해진 지점의 `scripts/harness/issues.mjs`이고, 빠뜨림은 PR 생성 훅(`issue-check`, `gate-check --final`)과 조정자 재검증이 잡는다. 계획 "막힌 것 / 물을 것"에는 번호만 적는다.
11. **계획의 기계 표시.** 단계 계획 머리와 Task 머리에 `**Depends on:**`(머지돼 있어야 하는 단계·Task), Task 제목이나 Step 줄 끝에 `[HUMAN-GATE: device|account|mac|legal|money]`를 둔다. 게이트 ID는 Task 전체면 `M<N>-T<k>`, Step이면 `M<N>-T<k>-S<s>`. Task 완료 기준은 main의 계획 체크박스다. 단계 완료 판정 Task는 항상 Task 게이트로 둔다. 게이트 ID가 위치로 정해지므로 새 Task·Step은 끝에 붙이고 번호를 다시 매기지 않는다. gate-check는 merge-base 계획에 있던 게이트 ID가 사라지거나 표시 형식이 틀리면 막고, risk-scan은 `## HUMAN-GATE 상태` 행을 `완료`로 바꾼 변경(`gate-marked-done`)을 사람 확인으로 돌린다.
12. **plan-status의 gated 규칙.** ([ADR-0023](ADR-0023-defer-device-gates.md)에서 고침: `출시 전` 라벨 게이트는 Task 시작·의존을 막지 않고, account만인 Step 게이트는 코드 Step이 남아 있으면 Task를 막지 않는다.) Task의 게이트(Task 머리 게이트 또는 그 Task의 Step 게이트) 중 하나라도 harness-id가 같은 열린 `human-gate` 이슈가 있으면 그 Task는 `gated`이고 작업자에게 다시 주지 않는다. 단계 의존(`M<N>`)은 그 단계의 모든 Task가 끝났거나, 남은 Task가 Task 머리 게이트이고 그 이슈가 열려 있으면 충족한다. 조회가 실패하면 시작 가능 목록을 비운다.
13. **plan-cascade 차단 제거.** 병렬 작업에서는 "앞 단계 완료"가 기준이 아니므로 `plan-cascade.mjs`의 gate·gate-shell(이후 계획 체크와 코드 쓰기 차단)과 그 테스트를 지웠다. SessionStart `check` 안내는 남기고, 작업자는 시작할 때 `plan-cascade` 스킬 in 모드로 머지된 PR과 `fix-in:M<N>` 이슈를 자기 계획에 반영한다. 반영 기록 단위는 머지된 PR(`#<PR>(YYYY-MM-DD)`)이다.
14. **품질 게이트 한 곳.** 검사 본문은 `scripts/harness/verify.mjs`다. 커밋 훅은 `--fast --staged`, 작업자·Codex·CI는 전체를 돈다. 하네스 테스트는 `npm run test:harness`(따옴표 글롭 `node --test "scripts/harness/**/*.test.mjs" ".claude/hooks/*.test.mjs"` — Node 24에서 디렉터리 인자가 동작하지 않음). risk-scan 탐지는 verify를 실패시키지 않고 `사람 확인` 줄로 표시하며, 머지 단계에서 `needs-human`으로 막는다.
15. **커버리지 기준.** jest 줄 커버리지 `lines = 98`(2026-11-25 측정 98.91%의 내림), 대상 `src/features/**/*.ts`, `src/lib/**/*.ts`, `supabase/functions/_shared/**/*.ts`. 낮추는 변경은 품질 설정 변경이라 사람 확인 대상이다. 같은 변경에 테스트 파일이 하나도 없이 TDD 예외가 아닌 `src/`·`supabase/` 코드가 바뀌면 verify가 실패한다.
16. **CI.** PR과 main push에서만 돈다(Actions 사용 시간 절약). `verify`, `docs-harness`, `secrets`(gitleaks), `audit`. 체크아웃은 PR head SHA로 하고 `git switch -C <head_ref>`로 브랜치 이름을 맞춘다(브랜치 기반 게이트가 detached HEAD에서 건너뛰지 않게, 이름은 env로 넘겨 주입 방지). `npm audit --audit-level=high`는 step에서 경고만 남긴다(job `continue-on-error`는 check 결론을 실패로 남겨 merge.mjs가 막기 때문에 쓰지 않음).
17. **보안 다섯 겹.** 구현 전 검토(`plan-security review`, `security-reviewer` 에이전트) → 구현 → 구현 후 확인(`plan-security report`) → 기계 게이트(security-gate, risk-scan) → CI. PR `## 보안` 절의 `미룸`은 실제로 미룬 항목에만 쓴다(merge.mjs가 글자로 거부한다).

## 이유
- 작업자마다 독립 문맥을 쓰고 ask/reply·우편함을 기본으로 주는 Orca가 이미 쓰이고 있어, 메인 세션 문맥에는 한두 줄 알림만 쌓인다. 상태는 모두 바깥(Orca Run, GitHub PR·이슈·코멘트, 계획 문서)에 있어 메인 세션을 언제 비워도 잃지 않는다.
- 서버 쪽 머지 차단이 없으므로, 머지 판단을 한 스크립트에 모으고 그 스크립트와 하네스 자체를 사람만 바꿀 수 있게 해야 "에이전트가 하네스를 고쳐 스스로 머지"하는 실패를 막을 수 있다.
- "나중에"는 대화에서 나오므로 훅으로 이슈 생성 순간을 잡을 수 없다(설계 9.1). 만드는 지점을 스크립트로 고정하고, 빠뜨림을 게이트로 잡는다.

## 대안(설계 4장)
- **Claude Code 내부만(서브에이전트 + worktree 격리):** 도구 하나로 끝나지만 서브에이전트가 다시 서브에이전트를 못 불러 Task 리뷰가 약하고 메인 문맥이 빨리 찬다. 기각.
- **클라우드 예약 에이전트:** PC가 꺼져도 진행되지만 보고가 메인 세션으로 오지 않고 브라우저·`.env.local`을 못 쓴다. 기각.
- **GitHub 브랜치 보호:** 비공개 무료 플랜에서 불가. 유료 전환은 사용자가 따로 정한다.

## 결과와 빈틈(설계 14장)
- Orca·PC가 켜져 있어야 진행된다. 동시 작업자 수만큼 사용량이 는다(상한 3). 결정·버그 세션도 동시 작업자 상한에 포함한다.
- 작업자 권한 모드: Orca 새 탭 에이전트 설정이 `bypassPermissions`면 허용·거부 목록이 무력해진다. `settings.json`에 `disableBypassPermissionsMode`는 넣지 않고(조정자 판정), 조정자가 시작 절차에서 사용자에게 한 번 확인한다.
- risk-scan, 권한 deny, guard-harness는 문자열 검사라 의도적 우회(변수로 본문 넘기기, 별칭 등)는 막지 못한다. 목표는 에이전트의 실수와 편법이고, 마지막 방어선은 security-reviewer와 CI다.
- 자동 머지된 변경이 실기기에서 깨질 수 있다. 기기 확인은 HUMAN-GATE로 남고, 단계 완료 판정 Task는 항상 게이트다.
- 허용 목록이 처음엔 부족해 작업자가 권한 확인에서 자주 멈출 수 있다. `harness-allow` 이슈에 모아 늘린다.
- RLS 전수 검사(설계 7.1 "모든 테이블이 RLS on이고 정책 1개 이상")는 보류했다. `push_outbox`, `storage_deletions`가 RLS on·정책 0개(권한 회수로 실제 노출 없음)라 실패한다. 거부 정책 마이그레이션(권장)과 기준 완화 중 사용자 결정을 기다린다(하네스 계획 "막힌 것"). 그동안 임시 장치로 risk-scan `sql-create-table`이 새 테이블을 만드는 마이그레이션을 사람 확인으로 돌린다.
- 다른 터미널에서 `run-use`로 Run 이어받기는 시험하지 못했다. 안 되면 같은 터미널에서 `/clear` 후 `/main`을 쓴다.

## 변경 기록
- 2026-11-25: 조정자 스킬 이름을 `main`에서 `main-session`으로 바꿨다(`/main`으로 부를 수 없었음). 명령은 `/main-session`이다. 이 ADR 본문과 설계·계획 문서의 `/main`은 당시 기록이라 그대로 둔다.
