# 자율 진행 하네스 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**상태:** 진행 중

**Goal:** `/main` 한 번으로 승인된 계획을 Orca 작업자들이 병렬로 구현·PR·조건부 자동 머지하고, 사람 몫은 결정 세션과 GitHub 이슈로만 올라오는 하네스를 만든다.

**Architecture:** 판정 로직은 `scripts/harness/*.mjs`(Node 24, 의존성 없음, `node --test`)에 두고, 순수 함수 + 얇은 CLI로 나눈다. `gh`·`git`·`orca` 호출은 주입 가능한 `runner`로 감싸 테스트에서 가짜로 바꾼다. Claude 훅(`.claude/hooks/`)은 이 스크립트를 부르기만 한다. 사람이 읽는 절차는 스킬(`.claude/skills/`)과 세션 지시 템플릿(`scripts/harness/*-spec.md`)에 둔다.

**Tech Stack:** Node 24(`node:test`, `node:assert/strict`, `node:child_process`), GitHub CLI `gh`, Orca CLI `orca orchestration`, GitHub Actions, 기존 Jest·PGlite `test:db`.

**Spec:** `docs/superpowers/specs/2026-11-25-autonomous-harness-design.md`

## Global Constraints

- 하네스 스크립트는 npm 의존성을 추가하지 않는다(Node 내장 모듈만). ESM `.mjs`.
- 모든 텍스트 파서는 `\r\n`을 받는다(워크트리는 `core.autocrlf=true`).
- 외부 조회(`gh`, `git`, `orca`)가 실패하면 **닫힌 쪽으로** 판정한다: merge.mjs는 머지 안 함, plan-status는 시작 가능 목록을 비우고 이유 출력, 게이트는 실패.
- 비밀값·이메일을 출력·이슈·PR·Orca 메시지에 쓰지 않는다.
- 사람에게 보이는 문구는 한국어. 코드·식별자·명령은 원문.
- 브랜치: 작업자 `m<N>/<slug>`, 수정 `fix/<번호>-<slug>`, 하네스 `harness/<slug>`. 게이트 ID `M<N>-T<k>-S<s>`(Task 전체면 `M<N>-T<k>`), Task ID `M<N>-T<k>`.
- 라벨: `human-gate`, `decision-deferred`, `follow-up`, `bug`, `needs-human`, `stage:M<N>`, `blocks:M<N>` 또는 `blocks:M<N>-T<k>`, `fix-in:M<N>`/`fix-in:none`, `found-in:M<N>`.
- 이슈 본문 첫 줄에 `<!-- harness-id: <ID> -->`를 넣어 같은 ID를 찾는다.
- PR 본문 고정 절: `## 요약`, `## 끝낸 Task`(줄마다 `M<N>-T<k>`), `## 계획 대비 달라진 점`, `## 보안`, `## 사람 확인 필요`(없으면 `없음`), `## 이슈`.
- 조정자 판정 코멘트 첫 줄 `조정자 판정(통과, <40자 sha>, YYYY-MM-DD)`, 사람 승인 코멘트 첫 줄 `사람 승인(<40자 sha>)`.
- 이 계획 문서와 산출 문서에 다른 저장소 이름을 쓰지 않는다.
- **실행 환경:** origin/main에서 `harness/autonomous` 브랜치로 워크트리를 만들고, **실행 세션을 그 워크트리 폴더에서 연다**(지금 커밋 훅은 `CLAUDE_PROJECT_DIR`에서 검사하므로 다른 폴더에서 열면 엉뚱한 트리를 검사한다).

## Review Focus

1. **CRLF와 한국어 표:** `\r\n` 줄바꿈, 셀 안의 백틱·`|`(이스케이프 `\|`), 앞뒤 공백 → 파서가 같은 결과를 낸다. Task 2에 `table parses CRLF and escaped pipe` 테스트.
2. **코드 블록 안의 표시:** 계획의 ```` ``` ```` 안에 있는 `## 보안 검토`, `[HUMAN-GATE: ...]`, `- [ ]`는 무시한다. Task 2 `section ignores headings in fences`, Task 6 `extractGates ignores fenced tags`, Task 9 `parsePlan ignores fenced checkboxes`.
3. **조회 실패:** `gh`가 0이 아닌 코드·빈 출력·잘못된 JSON → merge 거부, plan-status 시작 목록 빔, 상황판 `(조회 실패: …)`. Task 9 `computeStatus with failed issues source starts nothing`, Task 10 `judge refuses when checks query failed`, Task 13 `render shows 조회 실패 line`.
4. **PR 파일 100개 초과·이름 변경:** 거부 경로를 이름 변경의 옛 경로로 빠져나가지 못한다. Task 10 `changedPaths includes rename sources` 테스트.
5. **Windows 경로 철자 우회:** `CLAUDE.md`를 `claude.md`, `.claude\settings.json`, `scripts/harness/./merge.mjs`로 써도 걸린다. Task 10 `pathProblem` 표 테스트, Task 11 `guard blocks case and backslash variants`.

---

## 파일 구조

```
scripts/harness/
  lib/md.mjs            마크다운 절·표·체크박스 파서 (공용)
  lib/exec.mjs          runner 주입형 명령 실행, ghJson (공용)
  verify.mjs            검사 묶음 실행(--fast/--full), 테스트 없는 변경 검사
  risk-scan.mjs         위험 변경 탐지
  security-gate.mjs     보안 절·커밋 순서·누락
  gate-check.mjs        HUMAN-GATE 추출·표 검사
  issues.mjs            이슈 만들기·찾기
  issue-check.mjs       PR 본문 이슈 번호 확인
  plan-status.mjs       단계·Task 상태 계산
  merge.mjs             자동 머지(다른 하네스 파일 import 금지)
  coordinator-check.mjs worker_done 재검증 요약
  status-board.mjs      상황판
  worker-spec.md decision-spec.md bug-spec.md fix-spec.md
  *.test.mjs            각 스크립트 옆
.claude/hooks/
  pre-commit.sh         (수정) verify --fast 호출
  pr-create-hook.mjs    (신규)
  guard-harness.mjs     (신규)
  main-hint.mjs         (신규) SessionStart 한 줄 안내
  plan-cascade.mjs      (수정) gate·gate-shell 제거
.claude/agents/security-reviewer.md
.claude/skills/{main,todo,plan-security,followup,bug-triage,console-ops}/SKILL.md, plan-cascade/SKILL.md(수정)
.github/workflows/ci.yml
supabase/tests/rls-coverage.test.ts
```

---

### Task 1: Orca 이어받기 시험 (스파이크, 코드 없음)

설계 8.6의 전제(다른 터미널에서 `run-use`로 Run을 이어받으면 읽지 않은 메일이 새 세션에 온다)를 확인한다. 결과가 다르면 Task 15의 `/main` 시작 절차를 바꾼다.

**Files:** 없음(결과는 이 계획 "알게 된 것"에 기록)

- [x] **Step 1:** 터미널 A의 Claude 세션에서 `orca orchestration run-create --objective "이어받기 시험"` → run_id 기록. `worker-start --spec "10초 기다린 뒤 worker_done으로 '안녕'만 보고" --worktree current --agent claude`로 작업자 하나 띄우고 A를 닫는다.
- [ ] **Step 2:** 터미널 B에서 새 Claude 세션 → `orca orchestration run-use --id <run_id>` → `orca orchestration check`. Expected: 작업자의 `worker_done`("안녕")이 B에 온다.
- [ ] **Step 3:** A를 닫지 않은 상태에서 B가 `run-use` 할 때의 응답(거부·경고·허용)을 기록한다.
- [x] **Step 4:** `orca terminal rename --terminal <handle> --title "시험"`이 작업자 탭 이름을 바꾸는지, `worker-list --json`에 `terminal`·`workspace` 값이 있는지 기록한다.
- [x] **Step 5:** `orca orchestration run-list --json` 출력에서 "진행 중 Run"을 판별할 필드 이름을 기록한다(Task 11 `main-hint`가 쓴다). 시험 Run을 정리한다.

---

### Task 2: 공용 파서와 실행기

**Files:**
- Create: `scripts/harness/lib/md.mjs`, `scripts/harness/lib/exec.mjs`
- Test: `scripts/harness/lib/md.test.mjs`, `scripts/harness/lib/exec.test.mjs`

**Interfaces:**
- Produces:
  - `section(text: string, heading: string): string | null` — `## <heading>` 다음 줄부터 다음 `## ` 전까지. 코드 펜스 안의 제목은 무시.
  - `table(text: string): { header: string[], rows: string[][] }` — 첫 GFM 표. 셀은 `plain()` 전 원문(앞뒤 공백 제거, `\|` → `|`).
  - `plain(cell: string): string` — `*`, `` ` ``, `_` 제거, 공백 정리.
  - `stripFences(text: string): string` — 펜스 안 줄을 빈 줄로 바꿈(줄 번호 유지).
  - `checkboxes(text: string): { line: number, checked: boolean, text: string }[]` — 펜스 밖 `- [ ]`/`- [x]`(대소문자 무시).
  - `run(cmd: string, args: string[], opts?: { cwd?: string, input?: string }): { status: number, stdout: string, stderr: string }` — `spawnSync`, Windows에서 `gh`·`npm`·`npx`는 `shell: true`.
  - `ghJson(args: string[], runner = run): any` — 0 아님·빈 출력·JSON 오류면 `Error('gh 조회 실패: <args 요약>: <stderr 첫 줄>')`를 던진다.

- [x] **Step 1: 실패하는 테스트** (`md.test.mjs`)
  - `section returns body until next h2`: `'## A\nx\n## B\ny'` → `section(...,'A') === 'x'`
  - `section ignores headings in fences`: ```` '## A\n```\n## B\n```\nz\n## C' ```` → `section(...,'A')`에 `z` 포함
  - `section returns null when missing`
  - `table parses CRLF and escaped pipe`: `'| a | b |\r\n|---|---|\r\n| x \\| y | `z` |'` → `rows[0] = ['x | y', '`z`']`, `plain(rows[0][1]) === 'z'`
  - `checkboxes skips fenced`: 펜스 안 `- [ ] a`는 빠지고 밖의 `- [X] b`는 `checked: true`
- [x] **Step 2:** `node --test scripts/harness/lib/` → FAIL(모듈 없음)
- [x] **Step 3: 실패하는 테스트** (`exec.test.mjs`): `ghJson throws on nonzero`(가짜 runner `{status:1, stdout:'', stderr:'boom'}` → 메시지에 `gh 조회 실패`), `ghJson throws on empty stdout`, `ghJson parses json`.
- [x] **Step 4:** 두 파일 구현 → `node --test scripts/harness/lib/` PASS
- [x] **Step 5:** 커밋 `feat(harness): 마크다운 파서와 명령 실행기`

---

### Task 3: verify.mjs와 커밋 훅 축소

**Files:**
- Create: `scripts/harness/verify.mjs`, `scripts/harness/verify.test.mjs`
- Modify: `.claude/hooks/pre-commit.sh`(분류 로직은 그대로, 검사 본문만 `node "$ROOT/scripts/harness/verify.mjs" --fast --staged` 호출로), `package.json` scripts(`"verify": "node scripts/harness/verify.mjs"`, `"test:harness": "node --test scripts/harness/ scripts/harness/lib/ .claude/hooks/"`), `jest.config.js`(`coverageThreshold`)
- Test: 기존 `.claude/hooks/pre-commit.test.sh`가 계속 통과해야 한다

**Interfaces:**
- Consumes: Task 2 `run`
- Produces:
  - `TDD_EXEMPT: RegExp[]` — `^app/`, `^modules/`, `^components/`, `\.d\.ts$`, `^src/.*/types\.ts$`, 설정(`\.(json|config\.js)$`), 문서(`\.md$`)
  - `isTestFile(p: string): boolean` — `\.test\.(ts|tsx|mjs)$` 또는 `^supabase/tests/`
  - `untestedChanges(changed: string[]): string[]` — `^(src|supabase)/`이고 TDD_EXEMPT·테스트 파일이 아닌 경로들. 단, `changed`에 테스트 파일이 하나라도 있으면 `[]`.
  - `checksFor(mode: 'fast' | 'full', ctx: { staged: string[] }): { name: string, cmd: string, args: string[] }[]`
    - fast: `lint-staged`; `typecheck`; 스테이지에 ts·tsx가 있으면 `jest --bail --findRelatedTests <파일들> --passWithNoTests`; `supabase/`가 있으면 `test:db`
    - full: `lint`, `typecheck`, `jest --ci --coverage`, `test:db -- --ci`, `test:harness`, `security-gate`, `gate-check`, `untested`(base는 `origin/main`)
  - CLI: `verify.mjs [--fast] [--staged] [--root <경로>] [--base <ref>]` — 항목마다 `통과|실패 <name>` 한 줄, 실패 출력은 stderr, 하나라도 실패하면 종료 코드 1.

- [x] **Step 1: 실패하는 테스트**
  - `untestedChanges flags src change without test`: `['src/features/care/logic.ts']` → 그 경로
  - `untestedChanges passes when a test changed`: `['src/features/care/logic.ts','src/features/care/logic.test.ts']` → `[]`
  - `untestedChanges ignores exempt`: `['app/(tabs)/index.tsx','src/lib/x.d.ts','docs/a.md']` → `[]`
  - `checksFor fast runs test:db only when supabase staged`
  - `checksFor full includes harness tests and gates`(이름 목록 비교)
- [x] **Step 2:** `node --test scripts/harness/verify.test.mjs` → FAIL
- [x] **Step 3:** 구현. `pre-commit.sh`의 `npx lint-staged` 이하 검사부를 verify 호출로 바꾼다(종료 코드 2·메시지 형식 유지).
- [x] **Step 4:** 커버리지 기준: `npx jest --ci --coverage --collectCoverageFrom='src/features/**/*.ts' --collectCoverageFrom='src/lib/**/*.ts' --collectCoverageFrom='supabase/functions/_shared/**/*.ts'`로 현재 줄 커버리지를 재고, `jest.config.js`에 `collectCoverageFrom` 같은 세 경로와 `coverageThreshold.global.lines = <측정값 내림 정수>`를 넣는다. 측정값은 이 계획 "결정 기록"에 적는다(ADR은 Task 16).
- [x] **Step 5:** `node --test scripts/harness/verify.test.mjs` PASS, `bash .claude/hooks/pre-commit.test.sh` PASS, `npm run verify` 실행해 `통과` 줄들 확인(security-gate·gate-check는 Task 5·6 전이므로 이 시점엔 `verify.mjs`가 파일이 없으면 `건너뜀`으로 표시하도록 한다 — 전부 생긴 뒤 Task 17에서 건너뜀 0건 확인)
- [x] **Step 6:** 커밋 `feat(harness): verify 하나로 품질 게이트 모으기`

---

### Task 4: risk-scan.mjs

**Files:** Create `scripts/harness/risk-scan.mjs`, Test `scripts/harness/risk-scan.test.mjs`

**Interfaces:**
- Consumes: Task 2 `run`
- Produces:
  - `scanDiff(diff: string): { rule: string, file: string, line: number, reason: string }[]` — 통합 diff에서 **추가된 줄**만 본다.
  - `definerWithoutSearchPath(sql: string): number[]` — `create [or replace] function … $$ … $$` 문 단위로 `security definer`가 있고 `set search_path`가 없는 문의 시작 줄.
  - `newDependencies(basePkg: object, headPkg: object): string[]` — head `dependencies`에만 있는 이름.
  - `PROTECTED_DOCS: RegExp[]` — `^docs/specs/[^/]+/requirements\.md$`, `^docs/design-docs/core-beliefs\.md$`, `^docs/product/PRD\.md$`, `^docs/SECURITY\.md$`, `^docs/QUALITY\.md$`
  - `GALLERY_ALLOW: RegExp[]` — `^src/features/chat/photo/`(M5 채팅 사진)
  - CLI: `risk-scan.mjs --base <ref> [--json]` — 탐지 0건이면 종료 0, 있으면 사유 목록 출력 후 종료 3.
- 규칙 id(설계 7.2): `sql-disable-rls`, `sql-drop-policy`, `sql-true-policy`, `sql-grant-anon`, `sql-definer-no-search-path`, `storage-public-bucket`, `sql-alter-policy`, `app-service-role`(`service_role`·`sb_secret_`·`SUPABASE_SERVICE_ROLE`, 단 `supabase/functions/`는 제외), `app-gallery-picker`(`launchImageLibraryAsync`·`expo-image-picker` import, GALLERY_ALLOW 제외), `log-sensitive`(`console.(log|info|warn|error)`·`Sentry.` 같은 줄에 `email|token|signedUrl`), `protected-doc`(파일 경로), `new-dependency`.

- [x] **Step 1: 실패하는 테스트** — 규칙마다 걸리는 diff 하나, 안 걸리는 diff 하나:
  - `flags disable rls in migration` / `ignores removed lines`(`-alter table x disable row level security`는 안 걸림)
  - `flags using true`(`using (true)`, `with check(true)` 공백 변형)
  - `flags definer without search_path` / `passes definer with set search_path = ''`
  - `flags public bucket`(`insert into storage.buckets (id, name, public) values ('v','v', true)`)
  - `flags service_role in src` / `allows service_role in supabase/functions`
  - `flags gallery picker outside chat photo`
  - `flags token in console.log`
  - `flags requirements.md change`
  - `newDependencies returns added runtime deps only`(devDependencies 무시)
- [x] **Step 2:** FAIL 확인 → **Step 3:** 구현 → **Step 4:** `node --test scripts/harness/risk-scan.test.mjs` PASS
- [x] **Step 5:** 커밋 `feat(harness): 위험 변경 탐지 risk-scan`

---

### Task 5: security-gate.mjs

**Files:** Create `scripts/harness/security-gate.mjs`, Test `scripts/harness/security-gate.test.mjs`

**Interfaces:**
- Consumes: Task 2 `section`, `table`, `plain`, `run`
- Produces:
  - `planForBranch(branch: string, plansDir: string): string | null` — `m<N>/…`면 `**단계:** M<N>` 머리를 가진 계획 파일 경로, 아니면 null.
  - `checkSecurity(input: { planText: string, commits: string[], prBody?: string, final: boolean, retro: boolean }): string[]` — 문제 목록(빈 배열이면 통과).
    1. 계획에 `## 보안 검토` 절과 표(헤더에 `위험`·`공격 시나리오`·`대응`·`위치`·`검증 테스트`)
    2. `retro`가 아니면: 커밋 제목 목록(오래된 순)에서 `docs(m<N>): 보안 검토 반영`이 첫 `feat(`보다 앞
    3. `## 보안 확인` 절이 있으면(또는 `final`이면 반드시) 표의 판정 칸에 `누락` 없음, `미룸`은 `미룸: <사유>` 형식(사유 비면 문제)
    4. `prBody`가 있으면 `## 보안` 절 존재
  - CLI: `security-gate.mjs [--root <경로>] [--base <ref>] [--final] [--pr]` — 현재 브랜치가 `m<N>/`·`fix/`가 아니면 `건너뜀` 출력, 종료 0. `fix/`는 4번만. `m<N>/retro-`로 시작하는 브랜치는 `retro: true`. `--pr`은 `gh pr view --json body`.

- [x] **Step 1: 실패하는 테스트**
  - `passes complete plan with review before feat`
  - `fails when review commit after first feat`
  - `retro branch skips commit order`
  - `fails on 누락 verdict` / `fails on 미룸 without reason` / `passes 미룸: 기기 필요`
  - `final requires 보안 확인 section`
  - `fix branch checks only pr body`
  - `planForBranch finds plan by 단계 header`(임시 폴더에 계획 2개)
- [x] **Step 2–4:** FAIL → 구현 → PASS
- [x] **Step 5:** 커밋 `feat(harness): 보안 단계 게이트 security-gate`

---

### Task 6: gate-check.mjs

**Files:** Create `scripts/harness/gate-check.mjs`, Test `scripts/harness/gate-check.test.mjs`

**Interfaces:**
- Consumes: Task 2, Task 5 `planForBranch`
- Produces:
  - `extractGates(planText: string, stage: number): { id: string, task: number, step: number | null, kinds: string[], line: number }[]` — 펜스 밖. `### Task k: … [HUMAN-GATE: a, b]`이면 `M<N>-T<k>`, Step 줄(`- [ ] **Step s:** … [HUMAN-GATE: a]`)이면 `M<N>-T<k>-S<s>`. 종류는 `device|account|money|legal|mac`만, 다른 값은 문제로 보고.
  - `GATE_COLUMNS = ['ID','단계','상태','blocks','산출물','이슈']`
  - `checkGateTable(gates, tableRows: string[][], opts: { final: boolean }): string[]` — 모든 게이트 ID가 표에 있음, 상태 ∈ {`완료`,`남음`}, `final`이면 `남음` 행 이슈 칸이 `#\d+`.
  - `checkGateIssues(rows, issues: { number: number, state: string, labels: string[], body: string }[]): string[]` — `남음` 행 이슈가 열려 있고 본문 harness-id가 ID와 같고 `blocks:` 라벨이 표의 blocks와 같음.
  - CLI: `gate-check.mjs [--root] [--final] [--issues] [--list [--stage M<N>]]` — `--list`는 ID·줄 번호 목록.

- [x] **Step 1: 실패하는 테스트**
  - `extractGates reads task and step tags`
  - `extractGates ignores fenced tags`
  - `extractGates rejects unknown kind`
  - `checkGateTable reports missing gate id`
  - `final requires issue number on 남음`
  - `checkGateIssues detects closed issue and wrong blocks label`
- [x] **Step 2–4:** FAIL → 구현 → PASS
- [x] **Step 5:** 커밋 `feat(harness): HUMAN-GATE 표 검사 gate-check`

---

### Task 7: issues.mjs

**Files:** Create `scripts/harness/issues.mjs`, Test `scripts/harness/issues.test.mjs`

**Interfaces:**
- Consumes: Task 2 `ghJson`, `run`; Task 6 `GATE_COLUMNS`, `extractGates`
- Produces:
  - `KINDS = { gate, deferred, followup, bug }` — 각 `{ titlePrefix, labels(fields) }`:
    - gate: `[HG <id>] <title>`, `human-gate`, `stage:<stage>`, `blocks:<b>`…
    - deferred: `[결정 미룸 <id>] <title>`, `decision-deferred`, `stage:<stage>`, 있으면 `blocks:…`
    - followup: `[후속 <fixIn>] <title>`(fixIn이 none이면 `[후속]`), `follow-up`, `fix-in:<fixIn>`, `found-in:<foundIn>`
    - bug: `[버그] <title>`, `bug`, `fix-in:<fixIn>`
  - `buildIssue(kind, f: { id, title, stage?, blocks?: string[], fixIn?, foundIn?, body }): { title: string, labels: string[], body: string }` — 본문 첫 줄 `<!-- harness-id: <id> -->`. 본문에 이메일 패턴(`\S+@\S+\.\S+`)이 있으면 `Error('이메일이 든 본문')`.
  - `harnessId(body: string): string | null`
  - `ensureIssue(kind, f, runner): { number: number, created: boolean }` — 같은 id 열린 이슈 있으면 재사용(라벨만 맞춤), 닫힌 것만 있으면 `Error('같은 ID의 닫힌 이슈 #N')`, 없으면 라벨 생성(`gh label create --force`) 후 `gh issue create --body-file <임시파일>`.
  - `listIssues(runner, labels?: string[]): Issue[]` — `gh issue list --state all --limit 500 --json number,title,state,labels,body`.
  - `fillGateTable(planText: string, numbers: Map<string, number>): string` — `## HUMAN-GATE 상태` 표의 이슈 칸 채움.
  - CLI: `issues.mjs <kind> --id <id> --title <t> --body-file <p> [--stage M<N>] [--blocks a,b] [--fix-in M<N>|none] [--found-in M<N>]` → 번호 출력. `issues.mjs gate --from-plan <plan파일>` → `남음` 행마다 ensureIssue 후 표에 번호 기록.

- [x] **Step 1: 실패하는 테스트**(가짜 runner로 호출 인자 기록)
  - `buildIssue gate title and labels`
  - `buildIssue followup none has plain prefix`
  - `buildIssue rejects email in body`
  - `ensureIssue reuses open issue with same harness-id`(create 호출 없음)
  - `ensureIssue throws on closed same id`
  - `ensureIssue creates labels then issue`
  - `fillGateTable writes numbers into 이슈 column`
- [x] **Step 2–4:** FAIL → 구현 → PASS
- [x] **Step 5:** 커밋 `feat(harness): 이슈 만들기·찾기 issues`

---

### Task 8: issue-check.mjs와 PR 생성 훅

**Files:**
- Create: `scripts/harness/issue-check.mjs`, `.claude/hooks/pr-create-hook.mjs`
- Test: `scripts/harness/issue-check.test.mjs`, `.claude/hooks/pr-create-hook.test.mjs`

**Interfaces:**
- Consumes: Task 2 `section`, Task 5·6 CLI
- Produces:
  - `missingIssueRefs(prBody: string): string[]` — `## 사람 확인 필요` 절이 `없음`이 아니면 목록 항목마다, `## 보안` 표의 `미룸:` 행마다, `다음 단계로 넘길 것`·`후속` 항목마다 `#\d+`가 없으면 그 줄. `## 사람 확인 필요` 절이 없으면 `'## 사람 확인 필요 절 없음'`.
  - `prCreateCommand(command: string): { isCreate: boolean, bodyFile: string | null }` — `gh pr create`/`gh pr new` 감지(heredoc 본문 제외), `--body-file`/`-F` 값.
  - 훅 동작(stdin JSON `tool_input.command`): 생성 명령이 아니면 종료 0. 현재 브랜치가 `m<N>/`·`fix/`인데 `--body-file`이 없으면 막음("`--body-file`로 본문을 넘기세요"). 있으면 `security-gate --final`, `gate-check --final`, `missingIssueRefs(본문)` 실행, 실패하면 stderr에 단계 이름과 사유, 종료 2. `risk-scan` 결과는 막지 않고 stderr 안내만(조정자가 라벨을 붙인다).

- [x] **Step 1: 실패하는 테스트**
  - `missingIssueRefs passes 없음`
  - `missingIssueRefs flags item without number`
  - `missingIssueRefs flags 미룸 row without number`
  - `prCreateCommand ignores heredoc text`(`cat <<EOF\ngh pr create\nEOF`는 생성 아님)
  - 훅 통합(`spawnSync`로 훅 실행, 임시 git 저장소 `m3/x` 브랜치): `blocks create without body-file`, `passes non-pr command`
- [x] **Step 2–4:** FAIL → 구현 → PASS
- [x] **Step 5:** 커밋 `feat(harness): PR 생성 전 보안·게이트·이슈 번호 확인`

---

### Task 9: plan-status.mjs

**Files:** Create `scripts/harness/plan-status.mjs`, Test `scripts/harness/plan-status.test.mjs`

**Interfaces:**
- Consumes: Task 2 `checkboxes`, `stripFences`, `ghJson`; Task 6 `extractGates`; Task 7 `listIssues`, `harnessId`
- Produces:
  - `parsePlan(text: string, file: string): { stage: number, file: string, depends: string[], tasks: { id: string, title: string, done: boolean, depends: string[], gates: string[] }[] } | null` — `**단계:** M<N>` 없으면 null. Task는 `### Task k:` 단위, `done` = 그 Task의 펜스 밖 체크박스가 1개 이상이고 모두 체크. 계획·Task 머리 `**Depends on:**` 값 파싱.
  - `expandDeps(tokens: string): string[]` — `M1` → `M1`(단계 전체), `M1-T1~T13` → `M1-T1`…`M1-T13`, `M2-T1, M2-T3` → 둘. 쉼표·가운뎃점(`·`) 구분.
  - `computeStatus(input: { plans, prs: { number, branch, body }[] | Error, issues: Issue[] | Error, workers: { title: string }[] | Error, maxWorkers: number }): { tasks: Record<string, 'done'|'open'|'running'|'gated'|'todo'|'ready'>, startable: { stage: string, tasks: string[] }[], errors: string[] }`
    - 단계 의존 `M1` 충족 = M1의 모든 Task가 `done`이거나 Task 머리에 HUMAN-GATE가 있고 그 게이트 이슈가 열려 있음(사람 일만 남은 단계는 다음 단계를 막지 않음).
    - `open`: 열린 PR 본문 `## 끝낸 Task`에 그 ID. `running`: 작업자 제목이 `M<N>:`로 시작하면 그 단계의 미완료 Task 전부.
    - `gated`: 의존은 충족됐지만 열린 이슈 라벨 `blocks:M<N>` 또는 `blocks:<Task ID>`가 있음.
    - `startable`: `ready` Task가 있고 `running`·`open` 작업이 없는 단계, 단계 번호 순, 전체 작업자 수가 `maxWorkers`(기본 3)를 넘지 않게.
    - 입력 중 하나라도 `Error`면 `startable = []`, `errors`에 이유.
  - CLI: `plan-status.mjs [--json] [--fixture <json파일>]` — 사람용 출력은 단계별 한 줄 + `시작 가능:` 줄.

- [x] **Step 1: 실패하는 테스트**(임시 계획 문자열로)
  - `parsePlan marks task done only when all steps checked`
  - `parsePlan ignores fenced checkboxes`
  - `expandDeps handles range and dot separator`
  - `task with open PR is open and stage not startable`
  - `blocks label gates task`
  - `stage dependency satisfied when only human-gate tasks remain with open issues`
  - `maxWorkers caps startable`
  - `computeStatus with failed issues source starts nothing`
- [x] **Step 2–4:** FAIL → 구현 → PASS
- [x] **Step 5:** 커밋 `feat(harness): 단계·Task 상태 계산 plan-status`

---

### Task 10: merge.mjs

**Files:** Create `scripts/harness/merge.mjs`, Test `scripts/harness/merge.test.mjs`

**Interfaces:**
- Consumes: 없음(**다른 하네스 파일 import 금지** — `node:` 모듈만)
- Produces:
  - `pathProblem(p: string): string | null` — 빈 경로, `\`, 제어 문자, `:`, `/`·`~` 시작, 빈 조각, `.`·`..` 조각, 끝이 점·공백인 조각, 앞 공백 조각, `~\d`(8.3) → 사유.
  - `DENY: { re: RegExp, why: string }[]` — 소문자 경로에 적용: `^scripts/harness/`, `^\.claude/`, `^\.github/`, `(^|/)claude(\.local)?\.md$`, `^agents\.md$`, `^docs/design-docs/core-beliefs\.md$`, `^docs/product/prd\.md$`, `^docs/specs/[^/]+/requirements\.md$`, `^docs/security\.md$`, `^docs/quality\.md$`, `^docs/superpowers/specs/`
  - `HARNESS_DENY_IDS` — 위 중 `--human-approved`로도 안 되는 하네스 항목(앞 5개).
  - `changedPaths(nameStatus: string): string[]` — `git diff --name-status -M` 출력에서 `R`·`C`의 옛 경로와 새 경로 모두.
  - `judge(pr, ctx: { paths: string[], humanApproved: boolean }): { ok: boolean, reasons: string[] }` — 설계 7.3의 1~7. `pr`은 `gh pr view --json number,state,baseRefName,isDraft,isCrossRepository,headRefOid,mergeStateStatus,statusCheckRollup,labels,body,comments`. 판정 코멘트는 `조정자 판정(통과, <sha>` 로 시작하는 **가장 마지막** 코멘트의 sha가 `headRefOid`와 같아야 함. `## 사람 확인 필요` 절 본문이 정확히 `없음`. 본문 `미룸` 0건. CI 0건이면 거부.
  - `preflight(runner): string[]` — `git rev-parse --show-toplevel`이 `git worktree list --porcelain` 첫 worktree와 같음, 현재 브랜치 `main`, `git rev-parse HEAD` = `git rev-parse origin/main`(먼저 `git fetch origin`), `git status --porcelain -- scripts/harness` 비어 있음.
  - CLI: `merge.mjs <PR번호> [--dry-run] [--human-approved]` — preflight → `gh pr view` → `git fetch origin pull/<n>/head` → `git diff --name-status -M origin/main...<sha>` → judge → `mergeStateStatus`가 `UNKNOWN`이면 3초 간격 3번 재조회 → `gh pr merge <n> --merge --match-head-commit <sha>`. 거부면 사유 줄 출력, 종료 1.

- [x] **Step 1: 실패하는 테스트**
  - `pathProblem` 표 테스트: `'a/../b'`, `'a\\b'`, `'docs/x.md.'`, `'docs/PROGRA~1/x'`, `'C:/x'`, `'/x'` → 사유 있음 / `'src/a.ts'` → null
  - `deny matches case variants`(`'Claude.md'`, `'.Claude/settings.json'`, `'docs/specs/02-groups/REQUIREMENTS.md'`)
  - `changedPaths includes rename sources`(`R100\tscripts/harness/merge.mjs\tsrc/x.mjs` → 두 경로)
  - `judge passes clean code PR`
  - `judge refuses when checks query failed`(빈 `statusCheckRollup`)
  - `judge refuses stale verdict sha`
  - `judge refuses needs-human label`, `judge refuses 미룸`, `judge refuses requirements path`
  - `human-approved allows requirements but not harness path`
  - `preflight refuses worktree session`(가짜 runner: toplevel ≠ 첫 worktree)
- [x] **Step 2–4:** FAIL → 구현 → PASS
- [x] **Step 5:** `node scripts/harness/merge.mjs 1 --dry-run`을 저장소 루트에서 실행해(PR #1은 머지됨) `PR이 OPEN이 아님` 사유로 거부되는지 확인
- [x] **Step 6:** 커밋 `feat(harness): 조건을 확인한 PR만 머지하는 merge`

---

### Task 11: 권한·차단 훅과 settings.json

**Files:**
- Create: `.claude/hooks/guard-harness.mjs`, `.claude/hooks/guard-harness.test.mjs`, `.claude/hooks/main-hint.mjs`, `.claude/hooks/main-hint.test.mjs`
- Modify: `.claude/settings.json`, `.claude/hooks/plan-cascade.mjs`(gate·gate-shell 모드 삭제), `.claude/hooks/plan-cascade.test.mjs`(삭제한 모드의 테스트만 제거 — 설계 8.3에서 기능 자체를 없앴기 때문. check 테스트는 유지)

**Interfaces:**
- Produces:
  - `isWorkerSession(cwd: string, runner): boolean` — `git -C <cwd> rev-parse --show-toplevel` ≠ `git worktree list --porcelain` 첫 `worktree` 경로(대소문자·구분자 정규화 비교). 조회 실패면 `true`(닫힌 쪽).
  - `PROTECTED: RegExp[]` — 소문자·`/` 정규화 경로: `^\.claude/`, `^scripts/harness/`, `^\.github/`, `(^|/)claude\.md$`, `^agents\.md$`
  - `blockReason(input: { tool_name: string, tool_input: object, cwd: string }, repoRelative: (p) => string): string | null` — 작업자 세션에서: Edit·Write·MultiEdit·NotebookEdit의 `file_path`가 PROTECTED; Bash·PowerShell 명령에 PROTECTED 경로와 쓰기 연산(`>`, `>>`, `tee`, `sed -i`, `mv`, `cp`, `rm`, `Set-Content`, `Out-File`, `Add-Content`, `New-Item`, `Remove-Item`, `Copy-Item`, `Move-Item`)이 같이 있음; `merge.mjs` 실행; `gh … pr merge`; `gh api`. 메인 세션(저장소 루트)에서는 `null`.
  - `main-hint.mjs`: SessionStart에서 `orca orchestration run-list --json`(Task 1에서 확인한 필드)로 진행 중 Run이 있으면 stdout 한 줄 `[부팅] 진행 중인 자율 작업이 있습니다. 이 세션을 메인 세션으로 쓰려면 /main 을 입력하세요.` 실패·없음이면 아무것도 출력하지 않음, 항상 종료 0, 5초 안.
- settings.json:
  - `permissions.allow`/`deny`: 설계 7.3 목록 그대로(Bash와 PowerShell 둘 다). 추가로 allow `Bash(gh pr edit * --add-label*)`, `Bash(node scripts/harness/*)`.
  - hooks: SessionStart → `plan-cascade.mjs check`, `main-hint.mjs`. PreToolUse `Bash|PowerShell` → `pre-commit.sh`, `pr-create-hook.mjs`, `guard-harness.mjs`. PreToolUse `Edit|Write|MultiEdit|NotebookEdit` → `guard-harness.mjs`. PostToolUse `Edit|Write|MultiEdit` → `plan-cascade.mjs check`.

- [x] **Step 1: 실패하는 테스트**
  - `guard blocks write to settings in worker session`
  - `guard blocks case and backslash variants`(`.Claude\\settings.json`, `Scripts/Harness/merge.mjs`)
  - `guard blocks shell redirect into harness`(`echo x > scripts/harness/merge.mjs`)
  - `guard blocks merge.mjs and gh pr merge and gh api`
  - `guard allows src edit in worker session`
  - `guard allows everything in main checkout`
  - `isWorkerSession true when git query fails`
  - `main-hint prints nothing when orca missing`
- [x] **Step 2–4:** FAIL → 구현 → PASS
- [x] **Step 5:** `node --test .claude/hooks/` 전체 PASS(plan-cascade check 테스트 포함)
- [x] **Step 6:** 커밋 `feat(harness): 작업자 하네스 쓰기·머지 차단과 허용 목록 권한`

---

### Task 12: coordinator-check.mjs

**Files:** Create `scripts/harness/coordinator-check.mjs`, Test `scripts/harness/coordinator-check.test.mjs`

**Interfaces:**
- Consumes: Task 3·4·5·6 CLI(자식 프로세스로 부름, 로직 복제 안 함), Task 2 `section`·`table`, Task 7 `listIssues`
- Produces:
  - `CHECKS = ['verify','security-gate','gate-check','risk-scan','pr','handoff','tests','fix-in','branch']`
  - `summarize(results: { name: string, status: '통과'|'실패'|'사람 확인'|'건너뜀', reason: string }[], logPath: string): string` — 항목마다 한 줄 + 마지막 줄 `로그: <경로>`.
  - `sampleTestNames(securityConfirmTable: string[][], max = 3): string[]` — 테스트 칸의 백틱 안 문자열 중 파일 이름(`\.(test\.)?(ts|tsx|mjs)$`)이 아닌 것.
  - `fixInHandled(issues, prBody, planText, stage): string[]` — 열린 `fix-in:M<N>` 이슈 중 `Closes #N`도 계획 "반영하지 않은 제안과 이유"의 `#N`도 없는 번호.
  - CLI: `coordinator-check.mjs <worktree> <branch>` — 각 항목 실행, 전체 출력은 `os.tmpdir()/coordinator-check-<branch에서 / → ->-<시각>.log`에 `===== <name> =====` 구간으로. risk-scan 탐지가 있으면 `gh pr edit <branch> --add-label needs-human`과 사유 코멘트를 남기고 `사람 확인`. 종료: 실패 있으면 1, 사람 확인만 있으면 3, 모두 통과 0.
  - `branch`: worktree의 현재 브랜치가 인자와 같음. 게이트가 `건너뜀`이면 실패.

- [x] **Step 1: 실패하는 테스트**: `summarize one line per check`, `sampleTestNames skips file names`, `fixInHandled reports unlinked issue`, `skipped gate counts as failure`(가짜 결과로 종료 코드 계산 함수 `exitCode(results)` 테스트)
- [x] **Step 2–4:** FAIL → 구현 → PASS
- [x] **Step 5:** 커밋 `feat(harness): 작업자 결과 독립 재검증 coordinator-check`

---

### Task 13: status-board.mjs와 /todo

**Files:**
- Create: `scripts/harness/status-board.mjs`, `scripts/harness/status-board.test.mjs`, `.claude/skills/todo/SKILL.md`

**Interfaces:**
- Consumes: Task 9 `parsePlan`·`computeStatus`, Task 7 `listIssues`·`harnessId`, Task 2 `ghJson`·`run`
- Produces:
  - `collect(runner, opts: { run?: string }): BoardData` — 소스별 try/catch: 계획(파일), PR(`gh pr list --state open --json number,title,headRefName,body,comments`), 이슈, Orca(`worker-list --json`, `task-list --run <id> --json`, `inbox --terminal run:<id> --json --full`, `terminal list --json`). Run id 없으면 `run-current`.
  - `render(data: BoardData, opts: { ids: boolean }): string` — 줄 머리 `[진행]`, `[작업자]`, `[내가 할 일]`, `[미룬 결정]`, `[후속·버그]`, `[조정자가 할 일]`(설계 8.7). 실패 소스는 해당 줄에 `(조회 실패: <이유 한 줄>)`. `ids`면 항목마다 `message_id`·`dispatch`.
  - `[내가 할 일]`: 탭 이름이 `답 필요: `로 시작하는 세션, `needs-human` PR, 열린 `human-gate`(blocks가 있는 것 먼저 3건 + 개수).
  - `[조정자가 할 일]`: handled=false 메일, 마지막 `조정자 판정(` 코멘트가 head sha와 다른 열린 PR, inbox의 결정 보고 중 `답: 나중에`인데 같은 `결정: <ID>`의 `decision-deferred` 이슈가 없는 것("이슈 없는 미룬 결정").
  - 출력 40줄 넘으면 각 목록을 줄이고 `외 N건`.
- `/todo` 스킬: frontmatter `disable-model-invocation: true`. 본문: `node scripts/harness/status-board.mjs` 실행, 출력을 코드 블록 그대로 보여 줌, 요약·추가 조회·처리 금지.

- [x] **Step 1: 실패하는 테스트**: `render shows 조회 실패 line`, `render lists 답 필요 tabs under 내가 할 일`, `render flags deferred decision without issue`, `render with ids adds message ids`, `render truncates long lists with 외 N건`
- [x] **Step 2–4:** FAIL → 구현 → PASS
- [x] **Step 5:** 커밋 `feat(harness): 상황판 status-board와 /todo`

---

### Task 14: 보안 검토 에이전트·스킬, RLS 전수 테스트, CI

**Files:**
- Create: `.claude/agents/security-reviewer.md`, `.claude/skills/plan-security/SKILL.md`, `supabase/tests/rls-coverage.test.ts`, `.github/workflows/ci.yml`, `.nvmrc`(`24`)

**내용 기준:**
- `security-reviewer.md`: frontmatter `tools: Read, Grep, Glob, Bash`. 설계 6.1의 역할 규칙, 6.2 점검표 전체, 6.3 과잉 방지 기준, 세 모드(`review M<N>`, `report M<N>`, 모드 없음)의 보고 형식(설계 6.1의 표 열 그대로). "사람이 결정할 것"은 작업자가 결정 요청 형식(계획 Task 15 worker-spec)으로 옮길 수 있게 쉬운 말·선택지별 결과·비용·되돌리기·권장으로 쓴다. 보고는 한국어.
- `plan-security/SKILL.md`: `review`/`report` 절차(설계 6.1), 계획에 넣을 `## 보안 검토` 틀과 인계 기록 `## 보안 확인` 틀, PR `## 보안` 절 틀(마지막 줄: "한계: 게이트는 절 존재와 순서만 확인합니다"), 커밋 메시지 `docs(m<N>): 보안 검토 반영`, 에이전트에게는 모드와 단계만 넘긴다는 규칙, 테스트 칸 백틱 안 이름은 테스트 코드 문자열 그대로.
- `rls-coverage.test.ts`:
  - [x] **Step 1:** 테스트 `RLS: public 스키마 모든 테이블이 RLS on이고 정책 1개 이상` — `createTestDb()` 후 `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and (not c.relrowsecurity or not exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=c.relname))` 결과가 `[]`.
  - [x] **Step 2:** `npm run test:db -- rls-coverage` → PASS 기대(이미 모두 RLS). 실패하면 테이블 이름을 이 계획 "막힌 것"에 적고 멈춘다(정책 추가는 이 계획 범위 밖).
- `ci.yml`: `on: pull_request`(base main), `push`(branches main). `permissions: contents: read, pull-requests: read`. `concurrency` 브랜치별 취소. job `verify`(ubuntu, Node `.nvmrc`, `npm ci`, `npm run verify -- --base origin/main`, checkout `fetch-depth: 0`, 30분), job `docs-harness`(`node --test scripts/harness/ scripts/harness/lib/ .claude/hooks/`, `bash .claude/hooks/pre-commit.test.sh`, PR이면 `ref: ${{ github.head_ref }}`로 체크아웃해 브랜치 이름 기반 게이트가 돌게 함, 10분), job `secrets`(`gitleaks/gitleaks-action@v2`, 전체 이력), job `audit`(`npm audit --audit-level=high`, `continue-on-error: true` — 경고만).
- [x] **Step 3:** 워크플로 문법은 로컬 도구를 새로 들이지 않고 Task 17의 PR CI 실행으로 확인한다. 여기서는 job 이름 4개(`verify`, `docs-harness`, `secrets`, `audit`)와 트리거가 위 기준과 같은지만 읽어 확인한다.
- [x] **Step 4:** 커밋 `feat(harness): 보안 검토 에이전트·절차, RLS 전수 테스트, CI` (RLS 전수 테스트 제외 — 막힌 것 참조)

---

### Task 15: 조정자·세션 스킬과 템플릿

**Files:**
- Create: `.claude/skills/main/SKILL.md`, `.claude/skills/followup/SKILL.md`, `.claude/skills/bug-triage/SKILL.md`, `.claude/skills/console-ops/SKILL.md`, `scripts/harness/worker-spec.md`, `scripts/harness/decision-spec.md`, `scripts/harness/bug-spec.md`, `scripts/harness/fix-spec.md`
- Modify: `.claude/skills/plan-cascade/SKILL.md`(in 모드 추가)
- Test: `scripts/harness/specs.test.mjs`

**내용 기준(설계 절 번호):**
- `main`: frontmatter `disable-model-invocation: true`. 8.4 전체(시작 절차 — Task 1 결과 반영, 매 깨어남 처리 순서, 탭 이름 규칙과 안내 문구, 알림 예시, question/worker_done/escalation 처리, 머지 후 재계산, `fix-in:none` 수정 작업자, 폴링 금지, `/clear` 지점), 8.5 결정 세션 띄우기·결과 전달, 8.6 교체, 9.3 게이트 닫기 근거, "건조 실행" 모드(작업자를 띄우지 않고 `plan-status` 결과, 채운 spec 앞부분, 실행할 `worker-start`·`rename` 명령을 보여 줌). 작업자 띄우기 명령: `orca orchestration worker-start --spec-file <채운 파일> --task-title "M<N>: <주제>" --worktree new-child --name m<N>-<slug> --base-branch main --agent claude`. 결정 세션: `--worktree current --keep-open`. 채운 spec은 scratchpad에 둔다.
- `worker-spec.md`: 8.2 절차 1~10, 결정 요청·게이트·worker_done 형식(설계 원문 그대로), 판정 범위 규칙, 탭 이름 금지, 비밀값 규칙. 자리: `{{STAGE}}`, `{{PLAN_FILE}}`, `{{BRANCH}}`, `{{TASKS}}`, `{{DEPENDS}}`, `{{PARALLEL}}`.
- `decision-spec.md`: 8.5 전체. 자리: `{{ID}}`, `{{KIND}}`, `{{SOURCE_DISPATCH}}`, `{{MESSAGE_ID}}`, `{{PLAN_FILE}}`, `{{QUESTION}}`, `{{WORKER_TAB}}`, `{{WORKER_WORKSPACE}}`, `{{RELATED}}`(PR·이슈 번호). 첫 화면 맨 위 보고서 링크(Artifact) 규칙 포함.
- `bug-spec.md`, `fix-spec.md`: 9.5와 9.3. 보고 형식 원문.
- `followup`: 9.2 후속 이슈 만들기(대상 단계 고르기 규칙, 본문 틀, `issues.mjs followup` 명령), 결정 세션은 만들지 않고 `후속:` 줄만.
- `bug-triage`: 9.5. 조정자는 직접 조사하지 않음, 버그 세션 띄우기(`--worktree new-child --keep-open`), 판정별 처리 표.
- `console-ops`: 7.4 네 줄 + "결정 세션으로 올릴 것" 목록.
- `plan-cascade` in 모드: 작업자 시작 시 main의 머지된 PR(앞 계획 반영 기록 이후)과 열린 `fix-in:M<N>` 이슈를 읽어 자기 계획을 고치고 `**앞 계획 반영:**`에 `#<PR>(날짜)`를 더함. fix-in 이슈는 Task로 넣거나 "반영하지 않은 제안과 이유"에 번호·사유.

- [x] **Step 1: 실패하는 테스트** `specs.test.mjs`:
  - `each spec template has only known placeholders`(템플릿별 허용 목록과 `{{…}}` 비교)
  - `worker-spec contains worker_done and decision formats`(`PR:`, `verify:`, `결정:`, `선택지:`, `권장:` 줄 존재)
  - `decision-spec puts report link first`(`보고서 링크`가 `이걸 왜 묻나`보다 앞)
  - `main skill is user-invoked only`(frontmatter `disable-model-invocation: true`)
- [x] **Step 2:** FAIL → **Step 3:** 파일 작성 → **Step 4:** PASS
- [x] **Step 5:** `/main 건조 실행` 절차를 손으로 따라 `node scripts/harness/plan-status.mjs`를 실제 저장소에서 돌려 출력이 나오는지 확인(Task 16 전이라 `Depends on`이 없어 모든 미완료 Task가 ready로 나와도 된다)
- [x] **Step 6:** 커밋 `feat(harness): /main 조정자와 작업자·결정·버그 세션 지시`

---

### Task 16: 규칙 문서·ADR·계획 표시 정리

**Files:**
- Modify: `CLAUDE.md`, `AGENTS.md`, `docs/QUALITY.md`(1장), `docs/design-docs/decisions/README.md`, `docs/design-docs/decisions/ADR-0012-plan-cascade.md`(맨 위 "대체됨: ADR-0020"), `docs/superpowers/plans/2026-11-23-m{1..5}-*.md`
- Create: `docs/design-docs/decisions/ADR-0020-autonomous-harness.md`

- [x] **Step 1: CLAUDE.md** — 설계 11장 표대로 바꾼다: "현재 단계" 절 삭제, "자율 진행" 절 추가(`/main`, `/todo`, `버그:`, 작업자 판정 범위, 멈추는 조건 10장 7개, 커밋 규칙: 작업자는 자기 브랜치에 Task마다 커밋·PR, 일반 세션은 요청 전 커밋 안 함, 머지는 merge.mjs만), 도구 절에 security-reviewer·verify, 세션 시작 절은 `/todo`로. AGENTS.md: "자율 작업자는 Claude만, Codex는 `npm run verify` 통과 후 커밋, merge.mjs 실행 금지". 저장소 밖 Claude 메모리(`feedback-wait-before-implementing`, `booting-mvp-project`)도 새 규칙에 맞게 고치고 진행 로그를 줄인다(커밋 대상 아님).
- [x] **Step 2: QUALITY.md 1장** — 표를 verify `--fast`/`--full`, PR 생성 훅, coordinator-check, CI, merge 조건 순서로. 커버리지 기준 값(Task 3 측정치)과 "테스트 없는 코드 변경" 규칙.
- [x] **Step 3: ADR-0020** — 결정(Orca 지휘, 자동 머지 정책과 거부 목록, 허용 목록 권한, 결정 세션, 이슈 4종, plan-cascade 차단 제거, Claude만 작업자, 커버리지 기준), 대안(설계 4장), 결과·빈틈(설계 14장). ADR README 표에 추가.
- [x] **Step 4: 계획 표시** — 각 단계 계획에 `**Depends on:**` 머리 추가(M2: `M1-T1~T13`, M3: `M2-T1, M2-T3`, M4: `M1-T1~T13`, M5: 각 Task의 "M<n> 완료 후 가능" 표기를 Task 머리 `**Depends on:**`으로), "사람 필요/기기 필요/사람 준비 필요" 표기를 `[HUMAN-GATE: device|account|mac|legal|money]`로 바꾼다. `node scripts/harness/gate-check.mjs --list --stage M1`~`M5`가 문제 없이 목록을 내는지 확인.
- [x] **Step 5: 완료 Task 맞추기(설계 12장)** — M1·M2의 각 Task를 코드·테스트 이름(`grep`)·커밋 메시지와 대조해 끝난 Task의 체크박스를 체크한다. 근거 표(`Task | 판정 | 근거(파일·테스트 이름·커밋)`)를 scratchpad `harness-task-audit.md`에 써 둔다(Task 17 PR 본문에 넣음). 애매한 Task는 체크하지 않고 표에 "확인 필요".
- [x] **Step 6:** `npm run verify` 통과 확인 → 커밋 `docs(harness): 자율 진행 규칙, ADR-0020, 계획 기계 표시`

---

### Task 17: 전체 확인과 하네스 PR

- [x] **Step 1:** `npm run verify` → 모든 줄 `통과`, `건너뜀` 0건(security-gate·gate-check는 `harness/` 브랜치라 `건너뜀`이 정상 — 이 둘만 예외로 허용하고 나머지는 0건)
- [x] **Step 2:** `node scripts/harness/plan-status.mjs` → 단계별 상태와 `시작 가능:`이 Task 16 체크 결과와 맞는지 눈으로 확인
- [x] **Step 3:** `node scripts/harness/status-board.mjs` → `(조회 실패` 줄이 Orca Run이 없어서 나는 것뿐인지 확인
- [x] **Step 4:** 최종 리뷰: `superpowers:requesting-code-review`(기준: 설계 문서, `docs/SECURITY.md`, core-beliefs). 지적 반영.
- [x] **Step 5:** push `harness/autonomous`, PR 생성(본문: 요약, 설계·ADR 링크, Task 16 완료 Task 근거 표, **사람이 머지해야 함**(거부 목록 경로), 머지 후 할 일: 아래 "다음 단계에 넘기는 것")
- [x] **Step 6:** CI 결과 확인. 실패하면 고쳐 다시 push. 머지는 사람이 한다.
- [x] **Step 7:** 머지 후(사람이 머지한 뒤, 저장소 루트에서) 이 계획을 `**상태:** 완료`로 바꾸고 계획 "막힌 것/물을 것"의 미결 질문(M1 3건, M2 4건, M3·M4·M5)을 `issues.mjs deferred`로 옮겨 계획에는 번호만 남긴다(설계 12장). 이 문서 변경은 `harness/deferred-issues` 브랜치 PR로.

---

## 다음 단계에 넘기는 것

- 첫 `/main`에서 할 정리(설계 12장): 본 저장소의 커밋 안 된 변경(ADR-0019, 01-auth 문서, M1·M5 계획)과 워크트리 3곳(M3 `m3-care-db`, M4 `m4-my-records-logic`, M5 `m5-launch-db`)을 각각 `m<N>/retro-<slug>` 브랜치로 커밋하고 보안 review/report를 소급해 PR로.
- M5 워크트리에 이미 `.github/workflows/ci.yml`과 `.nvmrc`가 있다. 하네스 PR이 먼저 머지되면 M5 retro PR에서 하네스 쪽 파일을 기준으로 합친다.
- 워크트리들의 브랜치 이름이 `healtheefart/m3-care-db` 형식(Orca 접두사)이다. retro PR은 새 이름 `m<N>/retro-<slug>`로 브랜치를 다시 만든다.
- M2 Task 2·4·7·8·9는 계획 "막힌 것" 물을 것 1~4의 답 전이라, 첫 `/main` 전에 Task 17 Step 7에서 `decision-deferred` 이슈를 `blocks:M2-T2` 등 라벨로 만들어야 `plan-status`가 막는다(지금은 `ready`로 나온다).
- M5-T11-S3의 "`main` 브랜치 보호(CI 필수)"는 비공개 무료 플랜이라 불가하다(ADR-0020). M5 작업자의 plan-cascade에서 고친다.
- `jest.config.js` `testPathIgnorePatterns`에 `<rootDir>/.superpowers/`를 더한 것은 품질 설정 변경이다. 하네스 PR 본문에 명시한다.
- M5 Task의 단계 의존(`M1`·`M2`·`M3, M4`)을 `M1-T1~T13`처럼 Task 범위로 좁힐지는 사람이 정한다. 지금은 M1 T14~T17(기기 확인)이 끝나야 M5 대부분이 시작된다.

- 주의: plan-status는 M3 T1~T7, M4·M5 일부를 `ready`로 낸다. 그런데 이 Task들은 워크트리 `m3-care-db`·`m4-my-records-logic`·`m5-launch-db`에 커밋 안 된 구현이 있다. 첫 `/main`은 retro PR(위 첫 줄)을 먼저 만들고, 그 PR이 열려 있는 동안은 같은 단계 작업자를 띄우지 않는다(plan-status가 열린 `m<N>/` PR이 있는 단계를 시작하지 않으므로 retro PR을 먼저 열면 지켜진다).
- 남은 Minor(최종 리뷰): gate-check 형식 검사 예외 절(`## 보안 검토` 등) 아래에 Task 줄이 오면 새 게이트 표시 오타를 못 잡음; CI 결과 0건이 끝없이 `재시도`가 될 수 있음(같은 PR이 여러 번 재시도면 escalation 규칙 필요). 첫 운영 중 후속 이슈로.

## 진행
- 2026-11-25: 계획 작성.
- 2026-11-25: 구현 시작(서브에이전트 방식, 워크트리 `harness-autonomous`). Task 1 끝.
- 2026-11-25: Task 2~16 구현·Task별 리뷰 끝(29커밋). 브랜치 전체 최종 리뷰 → 수정 2회(b0cf235, 7fe6ab2), 새 Critical·Important 없음. Task 17 Step 1~4 끝: `npm run verify` 전부 통과(risk-scan은 이 브랜치가 `docs/QUALITY.md`를 바꿔 `사람 확인` — 하네스 PR은 사람이 머지하므로 정상), plan-status·status-board 정상 출력.
- 2026-11-25: 사용자 결정 A로 RLS 모두 거부 정책 추가(9413df4). guard 등록(9de43bd). push, PR #2 생성, CI 4개(verify·docs-harness·secrets·audit) 통과. 남은 일: 사람 머지. Step 7은 머지 전에 미리 함(2026-11-25, 미결 질문 22건 → 이슈 #3~#24, M2·M5는 blocks 라벨로 해당 Task 막음). M5 시작 시점은 사용자 답이 없어 지금 설정(M1 완료 뒤) 유지.

## 알게 된 것
- 2026-11-25 (Task 1): `run-create --json` → `{"result":{"runId","objective"}}`. `worker-start --json` → `dispatchId`·`taskId`·`runId`·`terminal`·`workspace`(`<repoId>::<경로>`). `worker-list --json` 행에 `dispatchId`·`state`·`liveness`·`terminal`·`terminalState`·`workspace`가 있다(`title`은 없음 → 작업 제목은 `task-list`에서 본다). `check --json` 메시지에 `type`(`worker_done`)·`subject`·`body`·`payload.dispatchId`가 있다.
- `orca terminal rename --terminal <handle> --title <t>`는 작업자 탭 이름을 바꾼다(성공). `terminal list --json`에 `handle`·`title`·`worktreePath`·`branch`가 있다.
- `run-list --json`에는 진행 상태 필드가 없다(`id`·`objective`·`coordinator_handle`·`legacy`·`created_at`·`updated_at`, `--full`일 때). 다른 프로젝트 Run도 섞여 나온다 → 부팅 Run은 objective 접두사 `부팅 자율 진행`으로 구별한다.
- 다른 터미널에서 `run-use`로 이어받기(Step 2·3)는 사람이 연 별도 Claude 세션이 있어야 시험할 수 있어 확인하지 못했다. `/main`은 `run-current` → 없으면 `run-list`에서 부팅 Run을 찾아 `run-use` → 실패하면 "같은 터미널에서 `/clear` 후 `/main`"을 안내한다. 작업자는 조상 Run을 `run-use`할 수 없다(도움말).

## 결정 기록
- 2026-11-25: 하네스 PR은 사람이 머지한다(설계 7.3 거부 목록). PR 본문 `--body-file` 필수(PR 생성 훅이 본문을 읽기 위해).
- 2026-11-25: plan-cascade 훅의 gate·gate-shell 모드와 그 테스트를 지운다. 설계 8.3에서 기능을 없앴기 때문이며 테스트를 약하게 만든 것이 아니다.
- 2026-11-25: jest 줄 커버리지 기준 `coverageThreshold.global.lines = 98`(측정값 98.91%, 대상 `src/features/**/*.ts`·`src/lib/**/*.ts`·`supabase/functions/_shared/**/*.ts`). ADR은 Task 16.
- 2026-11-25: `test:harness`는 따옴표 글롭(`node --test "scripts/harness/**/*.test.mjs" ".claude/hooks/*.test.mjs"`)으로 돈다. Node 24에서 `node --test <디렉터리>`가 동작하지 않기 때문이다(CI도 같은 명령).
- 2026-11-25: CI `npm audit`는 step에서 경고(`::warning::`)만 남긴다. job `continue-on-error`는 check 결론을 실패로 남겨 merge.mjs가 막기 때문에 쓰지 않는다.
- 2026-11-25: CI 체크아웃은 PR head SHA로 하고 `git switch -C "$HEAD_REF"`(env로 전달)로 브랜치 이름을 맞춘다. detached HEAD에서 브랜치 기반 게이트가 건너뛰지 않게 하기 위해서다.
- 2026-11-25: `guard-harness` 훅의 PreToolUse 등록은 하네스 PR의 마지막 커밋에 넣는다. 이 실행 세션이 워크트리라 먼저 등록하면 작업자로 판정돼 이후 Task가 막히기 때문이다.
- 2026-11-25: merge.mjs 거부 목록을 설계 7.3보다 넓혔다: 품질 설정 파일(jest·eslint·tsconfig·`.gitattributes`·lint-staged·prettier·babel), `package.json`의 `scripts`·`lint-staged` 키, 심볼릭 링크·gitlink, 하위 폴더의 `.claude`·`CLAUDE.md`·`AGENTS.md`, `.mcp.json`, `.codex/`. 근거는 ADR-0020.
- 2026-11-25: 사용자 결정 A — `push_outbox`, `storage_deletions`에 모두 거부 정책을 추가한다(마이그레이션 `20261123000106_rls_deny_policies.sql`, 동작 불변). RLS 전수 테스트는 `supabase/tests/rls-coverage.test.ts`.

## 막힌 것 / 물을 것
- 2026-11-25: RLS 전수 테스트(Task 14 Step 1·2)가 `push_outbox`, `storage_deletions`에서 실패한다. 두 테이블은 RLS on, 정책 0개이고 anon·authenticated 권한을 회수해 실제 노출은 없다. 선택지 A(권장): 두 테이블에 모두 거부 정책 마이그레이션 — 동작 불변, 별도 작업. B: 기준을 "정책 1개 이상 또는 anon·authenticated 권한 없음"으로 — 설계 7.1 기준 변경이라 사람 확인. 테스트 파일은 `supabase/tests/rls-coverage.test.ts` → 2026-11-25 사용자 결정 A, 마이그레이션 `20261123000106_rls_deny_policies.sql`으로 해결
