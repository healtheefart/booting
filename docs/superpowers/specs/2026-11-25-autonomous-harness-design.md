# 자율 진행 하네스 설계

- 날짜: 2026-11-25
- 상태: 사용자 검토 중
- 관련: ADR-0010(superpowers 흐름), ADR-0012(plan-cascade)

## 1. 왜 만드나

지금은 사용자가 세션마다 일을 맡기고("진행해", "커밋해줘", "push하고 머지해줘"), 질문이 계획 5개와 워크트리 3곳에 흩어져 있다. 2026-11-22~25 대화 기록에서 드러난 문제는 다음과 같다.

- 질문이 구현 용어로 와서 "무슨 말인지 모르겠어"가 두 번, "어떤 걸 내가 결정할지 모르겠어"가 한 번 나왔다.
- 병렬 워크트리(M3·M4·M5)가 커밋 없이 쌓였고, 서로의 계획 문서를 동시에 고쳤다.
- 실행 스킬의 "알아서 판정하라"와 CLAUDE.md의 "스펙에 없으면 묻는다"가 부딪혀, 실행자가 문구 삭제를 혼자 정했고 수락 기준(CTAB-R4)을 고친 적도 있다.
- 브라우저 콘솔 작업에서 정책 동의 체크를 대신 했고, 사용자 탭을 바꿨다.
- "나중에 정하자"고 한 것과 작업 중 찾은 결함이 계획 문서 "막힌 것"과 메모리에만 남아, 한곳에서 볼 수 없다.

사용자가 원하는 것(원문 요지):
- 일을 맡기지 않아도 **알아서 진행**되고, **사람이 꼭 확인·결정해야 하는 것만** 보고된다.
- 코드 품질과 보안이 걱정되므로 **CI에서 제대로 검사**하고, 보안 가이드라인이 있는 하네스여야 한다.
- 사람 확인이 필요하면 **머지하지 않고** 보고하고, 결정에 따라 진행한다.
- 메인 세션은 **진행 상황과 "어느 세션에서 내 확인이 필요한지"만** 보여 준다. 자세한 결정은 **별도 세션**에서 하고, 그 세션에는 **보고서 링크**가 있다.
- 메인 세션은 하나다. 문맥이 차면 닫고, 새 세션에서 **`/main`을 직접 입력했을 때만** 그 세션이 메인 세션이 된다.
- 작업자 권한은 **허용 목록 방식**이다(2026-11-25 결정).

## 2. 목표 / 비목표 / 실패 조건

**목표**
1. `/main` 한 번으로 승인된 계획(M1~M5)의 "지금 할 수 있는 일"을 Orca 작업자들이 병렬로 구현하고, PR을 만들고, 조건을 통과하면 main에 머지한다.
2. 사람 몫(결정, 실기기·계정·돈·법적 동의)이 생기면 그 일만 멈추고, 결정 세션을 띄워 `답 필요:` 탭으로 안내한다. 다른 일은 계속 진행한다.
3. 보안은 구현 전 검토 → 구현 → 구현 후 확인 → 기계 게이트 → CI의 다섯 겹으로 본다.
4. 미룬 결정·남은 사람 일·찾은 결함·버그는 모두 **GitHub 이슈 하나의 목록**에 남고, 이슈가 의존 작업의 시작을 막거나 이후 작업의 Task가 된다.
5. 메인 세션 문맥에는 한두 줄 알림만 쌓이고, 언제 비워도(`/clear`, 새 세션) 상태를 잃지 않는다.

**비목표**
- GitHub 브랜치 보호(비공개 저장소 무료 플랜이라 불가, 403 확인). 유료 전환은 사용자가 따로 정한다.
- 클라우드 예약 에이전트, 사람 없이 도는 스토어 제출.
- 앱 기능 추가. 이 작업은 하네스만 바꾼다.

**실패 조건(동작해도 실패로 본다)**
- 사람 결정이 필요한 변경이 자동으로 main에 들어간다.
- 에이전트가 하네스·권한·보안 게이트·CLAUDE.md를 바꾸는 변경을 스스로 머지하거나 로컬에서 고쳐 쓴다.
- 메인 세션에 질문 본문·로그·diff가 쌓여 금방 다시 차거나, 질문이 다시 구현 용어로 온다.
- "나중에" 한 일이 이슈 없이 대화·문서에만 남아 잊힌다.
- 비밀값이 Orca 메시지, PR, 이슈, 보고서, 로그에 남는다.

## 3. 제약

- Windows PC, Git Bash·PowerShell. Orca 실행 중이어야 한다. Docker 없음(DB 테스트는 PGlite).
- GitHub 비공개 저장소, 무료 플랜: 서버 쪽 머지 차단 없음 → 머지 조건은 **로컬 스크립트 + Claude 권한 deny + 훅**으로 강제한다.
- core-beliefs와 CLAUDE.md 절대 규칙(수락 기준 낮추지 않기, `--no-verify` 금지, RLS 필수, 비밀 키 앱 금지)은 그대로다.
- Codex(AGENTS.md)에는 훅이 없다 → 같은 검사를 `verify.mjs`로 손으로 돌리고, CI가 마지막에 다시 잡는다.
- **자율 작업자는 Claude만 띄운다.** 머지·push 차단이 Claude 권한 deny와 훅에 있어서, Codex 작업자에게는 차단 장치가 없다. Codex는 사람이 직접 여는 일반 세션에서만 쓴다. (빌더 판단)

## 4. 접근 방식

| 안 | 내용 | 장단 | 결과 |
|---|---|---|---|
| A. Orca 지휘 | 메인 세션이 Orca Run을 만들고 작업자·결정 세션을 띄운다 | 작업자마다 독립 문맥, ask/reply·게이트 기본 제공, 이미 사용 중. Orca·PC가 켜져 있어야 함 | **선택** |
| B. Claude Code 내부만 | 서브에이전트(worktree 격리) + workflow | 도구 하나. 서브에이전트가 다시 서브에이전트를 못 불러 Task 리뷰가 약하고 메인 문맥이 빨리 참 | 기각 |
| C. 클라우드 예약 | 예약 실행, PR로 보고 | PC 꺼져도 진행. 보고가 메인 세션으로 안 오고 브라우저·`.env.local` 못 씀 | 기각 |

## 5. 전체 구조

```
사용자 ── /main ──▶ 메인 세션(조정자, Orca Run의 coordinator)
                     │  상태 계산(plan-status) → 작업자 띄우기 → 깨어나면 판정·전달
                     ├─▶ 작업자 "M3: 챙겨주기"  (worktree m3, 브랜치 m3/<slug>)
                     │     cascade-in → 보안 review → TDD 구현 → 보안 report → verify → PR → worker_done
                     ├─▶ 작업자 "M5: 출시 DB"   (worktree m5, …)
                     ├─▶ 결정 세션 "답 필요: 결정: M3-care-q1" (keep-open, 코드 수정 없음)
                     │     보고서 페이지 링크 + 쉬운 말 질문 → 사용자 결정 → worker_done → 조정자가 작업자에 reply
                     └─▶ 버그 세션 "답 필요: 버그: <증상>" / 수정 작업자 "수정: #N <증상>"
판정 통과 PR ──▶ merge.mjs (CI·게이트·리뷰·사람 확인 표시 확인) ──▶ main
미룬 결정·남은 게이트·후속 결함·버그 ──▶ GitHub 이슈(라벨로 분류) ──▶ 상황판·plan-status가 읽음
```

### 5.1 파일 배치

```
CLAUDE.md                         절대 규칙 + 자율 진행 규약(10장) — "현재 단계" 절은 삭제
AGENTS.md                         Codex용: CLAUDE.md 따르기 + verify.mjs 직접 실행
.claude/
  settings.json                   권한 allow/deny(7.3), 훅 등록
  agents/security-reviewer.md     읽기 전용 보안 검토 에이전트(6장)
  skills/
    main/SKILL.md                 조정자 (disable-model-invocation)
    todo/SKILL.md                 상황판만 보기 (disable-model-invocation)
    plan-security/SKILL.md        보안 review/report 절차
    plan-cascade/SKILL.md         기존 유지 + "in 모드"(작업자 시작 시 앞서 머지된 결과와 fix-in 이슈 반영) 추가
    followup/SKILL.md             범위 밖 결함·미룬 결정 → 이슈(9장)
    bug-triage/SKILL.md           "버그:" 제보 → 버그 세션 → 이슈·수정(9장)
    console-ops/SKILL.md          외부 콘솔 브라우저 작업 수칙(7.4)
  hooks/
    pre-commit.sh                 → verify.mjs의 빠른 모드 호출로 축소
    pr-create-hook.mjs            gh pr create 직전 security-gate·gate-check·issue-check
    guard-harness.mjs             작업자 세션의 하네스 쓰기·머지 명령 차단(7.3)
    plan-cascade.mjs              코드 쓰기 차단 기능은 제거, check 안내만 유지(8.3)
scripts/harness/
  verify.mjs                      lint·typecheck·jest·test:db·하네스 테스트·security-gate·gate-check·risk-scan
  plan-status.mjs                 단계·Task 의존과 이슈로 "시작 가능" 계산
  status-board.mjs                상황판(30줄 안팎)
  coordinator-check.mjs           worker_done 독립 재검증, 요약 줄만 출력
  security-gate.mjs               보안 절·커밋 순서·누락 판정 확인
  gate-check.mjs                  HUMAN-GATE 표 확인
  issues.mjs                      이슈 생성·조회 공용(게이트·미룬 결정·후속·버그, 9장)
  risk-scan.mjs                   위험 변경 탐지(7.2)
  merge.mjs                       자동 머지 판정·실행(7.3)
  worker-spec.md / decision-spec.md / bug-spec.md / fix-spec.md   세션 지시 템플릿
.github/workflows/ci.yml          verify 전체 + docs-harness job + 비밀값 스캔
```

각 스크립트는 같은 이름의 `*.test.mjs`를 두고 `node --test`로 검증한다(CI docs-harness job).

## 6. 보안 하네스

### 6.1 다섯 겹
1. **구현 전 검토**: 작업자가 `plan-security review`로 `security-reviewer`(읽기 전용 에이전트)를 부른다. 계획에 `## 보안 검토` 표(위험, 공격 시나리오, 기존/보완 대응, 위치, 검증 테스트)를 넣고, 보완 항목(★)을 Task·테스트에 실제로 반영해 `docs(m<N>): 보안 검토 반영`으로 커밋한다. 이 커밋이 첫 `feat(` 커밋보다 앞이어야 한다. 보완할 것이 없어도 "기존" 행으로 표를 남긴다.
2. **TDD 구현**: 보안 대응마다 "위험을 실제로 단언하는" 테스트(예: 다른 그룹 사용자로 select하면 0행, 로그를 캡처해 토큰이 없음)를 먼저 쓴다.
3. **구현 후 확인**: `plan-security report`로 같은 에이전트가 표의 각 행을 `구현됨`/`누락`으로 판정한다. 구현이나 테스트가 없거나, 테스트가 위험을 단언하지 않으면 `누락`이다. `누락`은 고치거나 `미룸: <사유>`로 남긴다(사유 없는 미룸은 게이트가 막음). 표에 없던 지적도 낸다. 결과는 인계 기록 `## 보안 확인`(위험, 대응 전(이 대응이 없으면 생기는 일), 대응 후, 구현 `파일:줄`, 테스트 이름, 판정)과 PR `## 보안` 절의 원본이 된다.
4. **기계 게이트**: `security-gate.mjs`(절 존재·커밋 순서·누락 없음), `risk-scan.mjs`(7.2), `pr-create-hook.mjs`가 PR 생성 직전에 막는다. 게이트는 산출물이 있는지만 본다. 내용이 충분한지는 security-reviewer와 사람(필요할 때)이 본다.
5. **CI**: 전체 테스트·게이트·비밀값 스캔을 다시 돌린다(7.1).

`security-reviewer`는 Read·Grep·Glob·Bash(읽기·테스트 실행)만 가지고, 판단만 하고 고치지 않는다(구현자가 자기 작업을 승인하는 구조 방지). 작업자의 결론("다 했다", "문제없다")은 넘기지 않고 모드와 단계 번호만 넘긴다. 비밀값을 발견하면 값이 아니라 위치만 적는다. 모드 없이 파일·diff·PR 범위를 주면 그 범위의 보안 지적만 낸다(수동 검토).

### 6.2 점검표
기준 문서: core-beliefs, `docs/SECURITY.md`, 해당 `docs/specs/*/requirements.md`. 대상이 건드리는 영역만 본다.

| 영역 | 볼 것 |
|---|---|
| RLS | 새 테이블마다 RLS on + 정책. 기본 "같은 그룹 멤버만". 쓰기는 `user_id = auth.uid()`. 다른 그룹 사용자로 0행인지 테스트 |
| security definer | `set search_path = ''`, 함수 안 `auth.uid()` 확인, authenticated·anon `execute` 회수 여부 |
| 키·비밀 | 앱(`EXPO_PUBLIC_*`)엔 URL·publishable 키만. `service_role`·시크릿은 Edge Function/EAS. `.env*` 커밋 금지 |
| Storage | 비공개 버킷, 경로에 `group_id`, 정책으로 멤버만, 짧은 서명 URL. 서명 URL을 로그에 남기지 않음 |
| 민감 데이터 | `push_tokens` 본인만, `custom_title` 본인만, 챙겨주기 당사자만, 내 기록 모음 본인만(SECURITY.md 표) |
| 푸시·로그 | 푸시 본문·Sentry·로그에 이메일·토큰·서명 URL·금액 입력값 없음 |
| Edge Function | 호출자 인증(Bearer 비밀 또는 JWT), 입력 검증, `service_role` 사용 범위 |
| 인증 | PKCE, 코드 1회 교환, 초대 코드 추측 불가·만료·정원 DB 확인 |
| 기록의 진짜성 | 갤러리 업로드 경로 없음(카메라만), `captured_at` 검증, `day_key` 서버 계산 |
| 남용 | 찌르기 1시간 1회, 기록 하루 30개, 신고·차단 규칙을 DB에서 강제 |
| 차단 | 차단한 사람의 조회에서만 거름, 차단 사실 노출 없음 |

### 6.3 과잉 방지 기준
- 보완 항목은 "이 앱에서 실제로 가능한 공격 시나리오 1줄"을 쓸 수 있을 때만 제안한다. "모범 사례상" 같은 일반론은 근거가 아니다.
- 새 의존성·외부 서비스·인프라가 필요한 보완은 제안하지 않는다. 정말 필요하면 "사람이 결정할 것"으로 보고한다.
- 다른 단계가 만들 코드에 대한 지적은 "다음 단계로 넘길 것"으로 분리한다(→ 후속 이슈).
- 설계 문서의 약속과 충돌하면 "사람이 결정할 것"으로 보고한다.
- 이미 계획에 있는 대응은 "기존"으로 표에 올리기만 한다.
- 설계에 근거 없는 정책 값(개수 상한, 길이 제한)은 `(값 확인 필요)`로 표시하고 그 값으로 진행한다. 이 표시는 PR "사람 확인 필요"로 올라간다.
- 뺀 후보는 "제안하지 않은 것"에 한 줄씩 남긴다.

## 7. 품질 게이트와 머지

### 7.1 검사 위치

| 위치 | 무엇 |
|---|---|
| 커밋 훅(`pre-commit.sh`) | `verify.mjs --fast`: lint-staged, typecheck, 관련 jest, `supabase/` 바뀌면 test:db |
| PR 생성 훅(`pr-create-hook.mjs`) | `security-gate --final`, `gate-check --final`, `risk-scan`, 이슈 번호 확인(9.4) |
| `verify.mjs`(작업자·Codex·CI 공용) | lint, typecheck, jest 전체(커버리지 기준 포함), test:db, 하네스 테스트, security-gate, gate-check, risk-scan, "테스트 없는 코드 변경" 검사 |
| `coordinator-check.mjs`(조정자) | 작업자 worktree에서 verify 재실행, security-gate `--final --pr`, gate-check `--final --issues`, PR·CI·충돌, 인계 기록 포함, 보안 표 테스트 이름이 실제 코드에 있는지(표본), fix-in 이슈 처리 여부(9.4). 전체 로그는 임시 파일로, 화면에는 항목별 `통과/실패 + 한 줄 사유`만 |
| CI(`ci.yml`) | `verify` job(전체), `docs-harness` job(하네스 테스트·게이트, 항상 실행), 비밀값 스캔(gitleaks), `npm audit --audit-level=high` |

- **CI 실행 시점**: `pull_request`와 main `push`만. 비공개 무료 플랜 Actions 사용 시간을 아끼기 위해서다. (빌더 판단)
- **npm audit**: 머지 차단이 아니라 경고다. 그 PR이 의존성을 추가·변경해 high 이상이 새로 생기면 `needs-human`. (빌더 판단)
- **"테스트 없는 코드 변경" 검사**: `src/`·`supabase/`에서 TDD 예외(CLAUDE.md: `app/`, `modules/`, `components/`, 타입·설정·문서)가 아닌 파일이 바뀌었는데 같은 PR에 테스트 파일 변경이 없으면 실패.
- **커버리지**: `src/features/**`, `src/lib/**`, `supabase/functions/_shared/**` 줄 커버리지 기준을 둔다. 기준 값은 현재 측정치를 넘지 않는 선에서 빌더가 정하고 ADR에 남긴다(낮추는 변경은 사람 확인 대상).
- **RLS 전수 검사**: test:db에 "public 스키마의 모든 테이블이 RLS on이고 정책이 1개 이상" 테스트가 없으면 추가한다.

### 7.2 risk-scan — 사람 확인으로 돌리는 위험 변경
PR diff(추가된 줄)에서 아래를 찾으면 PR에 `needs-human` 라벨과 사유를 붙이고, merge.mjs는 머지하지 않는다.
- SQL: `disable row level security`, `drop policy`, `using (true)`·`with check (true)`, `grant … to anon`, `security definer`인데 `search_path` 고정 없음, Storage 버킷 `public = true`, 기존 정책 조건을 넓히는 `alter policy`
- 앱 코드: `service_role`, `sb_secret_`, `SUPABASE_SERVICE_ROLE`, 갤러리 선택(이미지 피커·파일 고르기·사진 앱 모듈과 그 네이티브 모듈 이름, `pickFileAsync`. `eslint.config.js`의 GALLERY_MODULES·GALLERY_LOAD_SYNTAX·PICK_FILE_SYNTAX와 같은 목록. 채팅 사진(M5) 경로는 이미지 피커만 허용 목록으로 예외, 금지를 확인하는 `scripts/lint-rules.test.ts`는 제외, #143)
- 로그: `console.log`/Sentry에 `email`, `token`, `signedUrl` 식별자
- 파일: `docs/specs/*/requirements.md`, `docs/design-docs/core-beliefs.md`, `docs/product/PRD.md`, `docs/SECURITY.md`, `docs/QUALITY.md`
- 의존성: 새 런타임 의존성 추가(`package.json` dependencies)

탐지는 문자열 기반이라 완벽하지 않다. 오탐은 허용한다(사람이 보면 됨).

### 7.3 merge.mjs — 자동 머지 조건
정책: **"코드도 자동, 위험·하네스·기준 문서는 사람"**. 아래를 모두 만족하면 검사한 head 커밋 그대로 `gh pr merge --merge --match-head-commit <sha>`로 머지한다. 하나라도 어긋나면 이유를 출력하고 종료 코드 1(머지 안 함). `--dry-run`은 판정만 한다.
1. PR이 OPEN, base main, draft 아님, 포크 아님
2. CI 검사가 하나 이상 있고 모두 SUCCESS·SKIPPED·NEUTRAL, `mergeStateStatus` CLEAN(UNKNOWN이면 몇 번 다시 조회)
3. 조정자 판정 코멘트(`조정자 판정(통과, <sha>)`)가 head 커밋 SHA와 일치
4. `needs-human` 라벨 없음, PR 본문 `## 사람 확인 필요`가 "없음"
5. 보안 절 `미룸` 0건
6. 변경 경로(이름 변경의 옛 경로 포함)가 **거부 목록**에 없음:
   - 하네스 자신: `scripts/harness/**`, `.claude/**`, `.github/**`, `CLAUDE.md`, `AGENTS.md`
   - 원칙·기준: `docs/design-docs/core-beliefs.md`, `docs/product/PRD.md`, `docs/specs/*/requirements.md`, `docs/SECURITY.md`, `docs/QUALITY.md`
   - 설계: `docs/superpowers/specs/**`
   - 경로는 정규형만 받는다. 백슬래시, 제어 문자, 콜론, 절대 경로, `.`·`..`·빈 조각, 끝이 점·공백인 조각, 8.3 짧은 이름 형태가 있으면 거부한다(같은 파일을 다른 철자로 가리키는 우회 차단). 거부 목록은 소문자로 비교한다.
   - 판정 로직은 merge.mjs 한 파일 안에만 둔다(다른 하네스 파일 import 금지).
7. `--human-approved`: `pr-review` 결정 세션에서 사람이 "머지"를 정했을 때만. 4·5번 대신 PR 코멘트 `사람 승인(<sha>)`가 head와 일치하는지 본다. 6번 중 하네스 경로는 이 옵션으로도 머지하지 않는다(사람이 직접 머지).

**로컬 변조 방지 (빌더 판단)** — 목표는 에이전트의 실수와 편법을 막는 것이고, 사람 수준의 의도적 공격까지는 아니다.
- merge.mjs는 **조정자만, 저장소 루트(main 체크아웃)에서만** 실행한다. 실행 전 로컬 main이 `origin/main`과 같고 `scripts/harness/`에 커밋 안 된 변경이 없는지 확인하고, 아니면 거부한다.
- `guard-harness.mjs`(PreToolUse): 작업자 세션(cwd가 저장소 루트가 아님)에서 `.claude/**`, `scripts/harness/**`, `.github/**`, `CLAUDE.md` 쓰기(Edit·Write·셸 리디렉션), `merge.mjs` 실행, `gh pr merge`·`gh api` 머지를 막는다. 하네스 작업은 저장소 루트의 일반 세션(사람이 연 세션)에서 한다.

**권한 모드 (사용자 결정 2026-11-25): 허용 목록 방식.** 작업자는 `bypassPermissions`로 띄우지 않는다.
- allow: `Read`, `Edit`, `Write`, `Glob`, `Grep`, `Skill`, `Agent`, `npm run *`, `npm ci*`, `npx jest*`, `npx tsc*`, `npx eslint*`, `npx prettier*`, `npx lint-staged*`, `node *`, git 읽기(`status`·`diff`·`log`·`show`·`rev-parse`·`branch`·`fetch`·`ls-remote`), `git add *`, `git commit *`, `git switch *`, `git checkout -b *`, `git pull --ff-only*`, 작업 브랜치 push(`git push -u origin m*/*`, `fix/*`), `gh pr create/view/list/checks/comment`, `gh issue *`, `gh label create *`, `gh auth status*`, `orca orchestration *`, `orca skills get *`, `orca status*`, `orca terminal rename *`. 같은 목록을 PowerShell에도 둔다.
- deny: main 직접 push(`git push origin main*`, `HEAD:main`), force push(`--force`, `-f`), `git reset --hard*`, `git clean -f*`, `rm -rf*`·`rm -fr*`, `Remove-Item * -Recurse*`, `gh pr merge*`, `gh * pr merge*`, `gh api *`(머지·graphql 포함), `curl *pulls/*/merge*`, `gh repo *`. 같은 목록을 PowerShell에도 둔다.
- `supabase`·`eas`처럼 외부 계정에 닿는 명령은 allow에 넣지 않는다(HUMAN-GATE로 사람이 한다).
- 작업자가 권한 확인 창에서 멈추면 조정자는 그 작업자 탭에 `답 필요: `를 붙이고 메인 세션에 한 줄로 알린다(`[M3] 권한 확인 필요: <명령 요지> → 탭 "답 필요: M3: 챙겨주기"`). 권한 확인은 그 탭에서만 답할 수 있으므로 **결정 세션 원칙의 유일한 예외**다. 위험해 보이는 명령이면 조정자가 Orca `deny`로 거절하고 이유를 준다.
- 같은 명령이 반복해서 멈추면 조정자가 "allow 추가 후보"로 모아 두었다가 하네스 변경(사람이 머지)으로 반영한다.

### 7.4 console-ops (외부 콘솔 브라우저 작업 수칙)
- 약관·정책 동의 체크, 유료 결제·플랜 변경, 계정 삭제는 하지 않고 결정 세션으로 올린다.
- 탭을 조작하기 전에 주소를 확인한다. 사용자 탭(다른 프로젝트·메일)은 건드리지 않는다.
- 값을 붙여넣은 뒤 그 칸을 다시 읽어 확인한다.
- 비밀값은 `.env.local`에만 쓰고 화면·대화·Orca 메시지·이슈에 출력하지 않는다.

## 8. 오케스트레이션

### 8.1 작업 단위와 상태 계산
- **작업자 하나 = Task 하나**(2026-12-01 바뀜, [ADR-0030](../../design-docs/decisions/ADR-0030-task-unit-workers-context-budget.md)). 작업 제목 `M<N>-T<k>: <주제>`, 브랜치 `m<N>/t<k>-<slug>`, worktree `m<N>-t<k>-<slug>`. PR 하나로 끝난다. 작업자 문맥은 40%(40만 토큰)를 넘지 않게 하고, 훅이 알리면 끝낸 것까지 PR을 내고 교대한다(`2026-12-01-context-budget-design.md`). 처음에는 "단계 계획 하나의 지금 할 수 있는 Task 묶음"이었다.
- 계획 문서에 기계가 읽는 표시를 더한다:
  - 계획 머리: `**Depends on:**` — 이 단계가 시작하려면 머지돼 있어야 하는 단계 또는 Task(예: `M1-T1~T13, M2-T1, M2-T3`).
  - Task 제목·Step: `[HUMAN-GATE: device|account|money|legal|mac]` — 지금의 "사람 필요", "기기 필요", "사람 준비 필요" 표기를 바꾼다. 게이트 ID는 `M<N>-T<Task>-S<Step>`.
  - Task 머리(선택): `**Depends on:**`으로 다른 단계 Task 의존.
- **Task 완료 기준 (빌더 판단)**: main에 있는 계획 문서의 Task 체크박스다. 작업자는 PR 안에서 끝낸 Task의 체크박스를 체크하고 PR 본문에 Task ID(`M3-T2` 등)를 적는다. PR이 열려 있는 동안은 PR 본문의 Task ID로 `open`을 정한다.
- `plan-status.mjs`는 계획 문서, GitHub PR 상태, 열린 이슈(9장의 `blocks:` 라벨), Orca `worker-list`로 단계·Task 상태(`merged`/`open`/`running`/`gated`/`todo`/`ready`)를 계산한다. `ready` Task마다 작업자 하나를 띄운다. Task의 `**Files:**` 목록이 진행 중·PR 중인 Task와 겹치지 않으면 같은 단계에서도 병렬로 띄우고, Files가 없는 Task는 그 단계에서 혼자 돈다(동시 작업자 상한 기본 3, ADR-0030). 머지되지 않은 PR 위에 다음 작업을 쌓지 않는다. `--assume-*` 옵션으로 gh 없이 가정 상태를 계산할 수 있다(테스트·건조 실행용).
- 병렬 충돌 방지: 작업자는 자기 단계의 계획·코드만 고친다. 다른 단계에 영향이 있으면 고치지 않고 후속 이슈(9장)로 남긴다. 마이그레이션 번호는 단계별 구간(M2 1xx, M3 2xx, M4 3xx, M5 4xx — 현재 관례)을 지킨다.

### 8.2 작업자 절차 (`worker-spec.md`)
1. 브랜치 만들기(Orca가 만든 worktree를 쓰고 새 worktree를 만들지 않는다)
2. `plan-cascade in`: 머지된 앞 작업의 인계 기록·실제 코드, 그리고 이 단계로 넘어온 `fix-in:M<N>` 이슈를 자기 계획에 반영(Task로 넣음)하고 커밋
3. `plan-security review` → 커밋
4. `superpowers:subagent-driven-development`로 Task 실행(TDD, Task별 리뷰). **판정 범위**: 실행자가 직접 정해도 되는 것은 계획 결함(오타·경로·이름·테스트 이름)뿐이다. 동작·문구·데이터·보관 기간·보안 경계를 바꾸는 판단은 결정 요청으로 올리고 **그 Task만** 멈춘다(10장). 이것이 superpowers "Rulings, not stalls"보다 우선한다.
5. HUMAN-GATE를 만나면 직접 처리하지 않고 `ask`로 고정 형식(10줄 이내)을 보낸다:
   ```
   게이트: M<N>-T<k>-S<s>
   할 일: <사람이 할 일 한 줄>
   확인할 것: <한 줄. 환경변수는 이름만>
   자세한 내용: <계획 파일>:<줄>
   이 게이트 산출물을 쓰는 이후 Task: <있음(Task k) / 없음>
   ```
   답이 "나중에"면 산출물을 쓰는 Task가 없을 때만 넘어가고 게이트를 `남음`으로 기록한다(→ 이슈).
6. 결정이 필요하면 `ask`로 **결정 요청 형식**을 보낸다(기술 용어 없이, 이름·플래그는 `자세한 내용`에만):
   ```
   결정: M<N>-<주제>
   질문: <한 문장. 무엇을 정해야 하나>
   배경: <왜 지금 정해야 하나, 한두 줄>
   선택지:
     A. <이름> — 결과: <앱·사용자·운영에 생기는 일> / 비용: <추가 작업·게이트·돈> / 되돌리기: <쉬움|어려움>
     B. …
   권장: <A|B> — <이유 한 줄>
   안 정하면: <답이 올 때까지 기다림 | 권장안으로 진행하고 기록>
   자세한 내용: <계획 파일>:<줄>
   ```
7. 범위 밖 결함을 찾으면 `followup` 스킬로 후속 이슈를 만들고 계속한다.
8. `plan-security report` → 인계 기록 `## 보안 확인`
9. 인계 기록 작성(계획 맨 아래 기존 4절 + `## 보안 확인` + `## HUMAN-GATE 상태` 표(ID·단계·상태(`완료`/`남음`)·blocks·산출물·이슈)), `남음` 행은 `issues.mjs gate`로 이슈를 만들고 번호를 적는다.
10. `verify.mjs` 통과 → push → `gh pr create`(본문: 요약, 끝낸 Task ID, 계획 대비 달라진 점, `## 보안`, `## 사람 확인 필요`, 남은 게이트·미룬 결정·후속 이슈 번호, `Closes #N`) → `worker_done`(10줄 이내):
    ```
    PR: <주소>
    verify: 통과 / 실패 N건(<항목>)
    보안: 구현 M/전체 T, 구현 전 보완 N건, 미룸 K건(<사유>)
    미완료: 없음 / <Task와 사유>
    이슈: 남은 게이트 #a,#b / 미룬 결정 #c / 후속 #d
    ```
- 자기 탭 이름은 바꾸지 않는다. 비밀값을 Orca 메시지로 요청하거나 출력하지 않는다(필요하면 "이 터미널에서 환경변수 `X`를 설정해 주세요").

### 8.3 plan-cascade와의 관계
- 지금 훅은 "단계 완료 → 이후 계획 반영 전 코드 쓰기 차단"이다. 병렬 작업에서는 단계 완료가 기준이 아니므로 **차단 기능을 없애고**, 작업자 시작 시 `plan-cascade in`으로 대신한다. SessionStart 안내(check)는 남긴다.
- 반영 기록 형식(`**앞 계획 반영:**`)은 유지하되 단위를 "머지된 PR"로 바꾼다(예: `#7(2026-11-26)`).

### 8.4 조정자 `/main`
- `disable-model-invocation: true`. 사용자가 `/main`을 입력할 때만 실행된다. 직접 구현하지 않는다.
- 시작: `orca skills get orchestration`, CLAUDE.md 읽기 → Orca 상태·`gh auth`·`git fetch` 확인 → 진행 중 Run이 있으면(`run-list`) `run-use`로 이어받고, 없으면 `run-create`. 이어받을 때 이전 조정자가 살아 있다고 보이면 바로 넘겨받지 않고 "이전 메인 세션을 닫았나요?"를 묻는다.
- 매번 `status-board.mjs --ids`로 상황을 보고 `[조정자가 할 일]`부터 처리한다. 원본 출력(이슈 본문, 로그, 인계 기록 전체)을 따로 읽지 않는다.
- **탭 이름**: 사용자 Orca 화면에는 `orca terminal rename`으로 붙인 이름만 보인다. 조정자는 세션을 띄운 직후 이름을 붙인다(`M<N>: <주제>`, `결정: <ID>`, `버그: <증상>`, `수정: #N <증상>`). 사람 차례인 동안만 앞에 `답 필요: `를 붙이고, 차례가 끝나면 작업 제목으로 되돌린다. 탭 이름은 조정자만 바꾼다. 세션 구별은 탭 이름이 아니라 작업 제목·dispatch ID로 한다. rename이 실패하면 다시 시도하지 않고 워크스페이스 이름으로 안내한다. `orca terminal switch`는 사용자가 요청할 때만.
- 안내 문구는 `워크스페이스 "<이름>"의 탭 "<탭 이름>"` 형식이다. 알림은 한두 줄:
  ```
  [M3] Task 4/7 진행 중
  [M3] 결정 필요 → 워크스페이스 "booting"의 탭 "답 필요: 결정: M3-care-q1"
    정할 것: 받는 사람이 알림을 꺼 두면 보호자에게 알릴까요? (권장: 알린다)
  [M5] PR #12 판정 통과 → 자동 머지함
  [M4] PR #13 사람 확인 필요(RLS 정책 변경) → 탭 "답 필요: 결정: M4-pr13"
  [후속] #21 fix-in:M5 차단한 사람의 찌르기 목록에 상대가 보임
  ```
- 작업자 `question`: 답이 계획·설계·사용자 지시에서 바로 나오면 조정자가 `reply`하고 한 줄로 알린다. 그 밖은 결정 세션을 띄운다. 형식을 어긴 질문(용어 위주, 압축 답 형식 요구)은 작업자에게 형식대로 다시 보내라고 한 번 `send`한다.
- `worker_done` → `coordinator-check.mjs` 요약만 본다(실패 항목만 로그 구간을 읽음) → 실패면 작업자에게 구체적 수정 지시(`send`) → 통과면 PR에 `조정자 판정(통과, <sha>, 날짜, 요약 줄)` 코멘트 → `merge.mjs` → 거부되면 그 이유로 결정 세션(`KIND=pr-review`)을 띄운다.
- 머지 후 `plan-status`를 다시 계산해 새로 `ready`가 된 단계의 작업자를 띄운다. `fix-in:none` 후속·버그 이슈가 있고 작업자 자리가 남으면 수정 작업자를 띄운다(9.3). 할 일이 없고 남은 일이 모두 사람 몫이면 상황판을 보여 주고 턴을 끝낸다.
- 폴링하지 않는다. 작업자를 띄우고 턴을 끝내면 Orca가 깨운다. 침묵·타임아웃만으로 실패라고 단정하지 않는다.
- `/clear` 하기 좋은 지점(판정 보고·결정 전달·이슈 처리 직후, 세션을 띄우고 턴을 끝내기 직전)을 한 줄로 알린다. 상태는 모두 바깥(Orca Run·inbox, GitHub PR·이슈·판정 코멘트, 계획 문서)에 있다. 대화에만 있는 결정이 있으면 비우기 전에 이슈·PR 코멘트·`send`로 남겼는지 확인한다.

### 8.5 결정 세션 (`decision-spec.md`)
- 결정은 **항상 새 결정 세션**에서 한다. `worker-start --worktree current --keep-open`, 탭 `답 필요: 결정: <ID>`. 같은 ID 세션이 있으면 `send`로 넘긴다.
- 종류: `gate`(HUMAN-GATE), `design`(설계·스펙 결정), `escalation`(작업자 중단), `pr-review`(머지 거부된 PR 확인), `deferred`(이전에 미룬 결정 이슈를 다시 꺼냄).
- 세션 첫 화면(사용자는 개발자가 아닐 수 있다. 기술 용어는 괄호에 한 번):
  1. **보고서 링크** — 결정 세션이 보고서를 claude.ai 비공개 페이지(Artifact)로 만들고 링크를 맨 위에 둔다. 같은 내용을 관련 PR·이슈(있으면)에 코멘트로 남긴다. 비밀값은 넣지 않는다.
  2. **이걸 왜 묻나**(앱을 쓰는 사람이나 운영에 무엇이 달라지나) / **사람이 할 일**(있으면, 안 하면 어떤 기능이 안 되는지) / **선택지 표**(선택지 | 앱에서 달라지는 점 | 추가 비용(작업·게이트·돈) | 되돌리기) / **권장**과 이유 / **답하는 법**(예: "권장대로", "완료", "나중에")
- 코드·문서를 고치지 않고, 커밋·PR·이슈 생성을 하지 않고, 작업자에게 직접 보내지 않는다. 비밀값을 받지 않는다(환경변수는 작업자 탭에서 직접 설정하도록 안내하고 이름과 "설정 완료"만 보고).
- 결정을 되읽어 확인받은 뒤 고정 형식으로 `worker_done`:
  ```
  결정: <ID>
  답: 완료 | 나중에 | <결정 요약 한두 줄>
  원 질문: <message_id> (dispatch <id>)
  근거: <사용자가 확인한 것 한두 줄. 비밀값 없음>
  후속: <대상 단계 | 한 줄 증상 | 파일:줄 | 원인 | 고칠 방향>   (대화 중 찾은 결함을 지금 안 고칠 때만, 건마다 한 줄)
  ```
- 조정자는 원 질문이 아직 답을 기다리면 작업자에게 `reply`로 전달하고, `답: 나중에`·`후속:`은 9장대로 이슈로 만들고, 탭 이름을 되돌리고, 한 줄로 알린다. 결정 세션은 닫지 않는다(사용자가 닫음). 사용자가 결정을 바꾸면 같은 형식으로 다시 보낸다.
- `pr-review` 결과: "머지"면 조정자가 PR 코멘트 `사람 승인(<sha>)`를 남기고 `merge.mjs --human-approved`. "수정"이면 작업자에게 전달.
- 수락 기준·core-beliefs를 바꾸는 결정은 결정 세션 결과를 받아 작업자가 문서를 고치고 ADR을 남긴다. 그 PR은 risk-scan이 `needs-human`을 붙이므로 `pr-review` 결정 세션에서 사람이 최종 확인한 뒤 머지된다.

### 8.6 메인 세션 교체
1. 메인 세션 문맥이 차면 그 세션을 닫는다.
2. 새 세션을 열고 `/main` 입력 → `run-use`로 Run을 이어받고, 읽지 않은 메일을 처리하고, 상황판을 보여 주고, 살아 있는 세션의 탭 이름을 다시 붙인다(기억에 기대지 않음).
3. `/main`을 입력하지 않은 세션은 일반 세션이다. SessionStart 훅은 진행 중 Run이 있으면 "메인 세션으로 쓰려면 `/main`" 한 줄만 보여 준다.
4. 조정자가 없는 동안에도 작업자는 계속 일하고, 보고는 Run 우편함(`run:<id>`)에 쌓인다. 이미 읽은 메일은 `orca orchestration inbox --terminal run:<id>`로 다시 볼 수 있다.
- 다른 터미널에서 `run-use`로 이어받기는 도움말로만 확인했다. 구현 첫 단계에서 시험하고, 안 되면 대안(같은 터미널 `/clear` 후 `/main`)을 쓴다.

### 8.7 `/todo`와 상황판
`/todo`는 `status-board.mjs` 출력을 코드 블록 그대로 보여 주기만 한다(요약·추가 조회·처리 안 함). 메인 세션이 아니어도 쓸 수 있다. 상황판은 소스(계획, 이슈, PR, Orca worker·task·inbox)를 따로 조회하고, 실패한 소스는 `(조회 실패: …)` 줄로 남긴다(추측으로 채우지 않음). 30줄 안팎:
```
[진행]      M3 running(T4/7) · M4 open(PR #13) · M5 gated(#30) · M2 ready
[작업자]    M3: 챙겨주기(dispatch …)
[내가 할 일] 결정 M3-care-q1(정할 것 한 줄, 권장) · PR #13 확인 · 게이트 3건(막는 것 먼저: #30 실기기)
[미룬 결정] 2건(#25 채팅 배지 집계, #27 Apple 계정)
[후속·버그] fix-in 4건, 담당 없음 1건(#31)
[조정자가 할 일] 처리 안 한 메일 1건, 판정 안 한 PR 0건
```

## 9. 이슈 — 미룬 것과 찾은 것의 한 목록

### 9.1 조사 결과
- "사람이 나중에 정한다", "지금 고치지 않는다"는 말은 도구 호출이 아니라 대화에서 나오므로, Claude 훅(도구 실행 시점에 도는 장치)으로는 **이슈를 만드는 순간**을 잡을 수 없다. 사용자 입력 훅(UserPromptSubmit)으로 "나중에"를 찾아 알림을 끼워 넣는 방법도 있지만, 오탐이 많고 강제가 아니라 권고에 그친다.
- 그래서 **만드는 것은 정해진 지점의 스크립트**가, **빠뜨리지 않게 하는 것은 게이트(훅·검증)**가 맡는다. 만드는 지점이 넷뿐이라(작업자의 게이트 `남음`, 작업자의 후속 결함, 결정 세션의 `나중에`·`후속:`, 버그 세션) 각 지점에 스크립트를 두고, PR 생성 훅과 조정자 검증이 "이슈 번호가 있어야 할 자리에 번호가 있는지"를 확인한다.
- 담당 단계가 없는 후속 이슈(`fix-in:none`)는 사람이 챙기지 않으면 열린 채 남기 쉽다. 그래서 조정자가 작업자 자리가 남을 때 수정 작업자를 띄워 처리한다(9.3).

### 9.2 이슈 종류와 라벨

| 종류 | 만드는 곳 | 라벨 | 제목 | 효과 |
|---|---|---|---|---|
| 남은 사람 일(게이트) | 작업자, `issues.mjs gate` | `human-gate`, `stage:M<N>`, `blocks:M<k>[-T<t>]` | `[HG M3-T9-S1] 실기기 확인` | 열려 있으면 blocks 대상이 시작되지 않음(`gated`) |
| 미룬 결정 | 조정자, `issues.mjs deferred`(결정 세션 `답: 나중에`) | `decision-deferred`, `stage:M<N>`, 필요하면 `blocks:…` | `[결정 미룸 M2-badge] 안 읽은 배지 집계` | blocks가 있으면 그 작업을 막음. 상황판 `[미룬 결정]`에 항상 보임 |
| 후속 결함 | 작업자 또는 조정자(결정 세션 `후속:`), `issues.mjs followup` | `follow-up`, `fix-in:M<k>`/`fix-in:none`, `found-in:M<N>` | `[후속 M5] <한 줄 증상>` | 시작 전 단계 M<k>가 `plan-cascade in`에서 Task로 넣음. 막지 않음 |
| 버그 | 버그 세션, `issues.mjs bug` | `bug`, `fix-in:…` | `[버그] <한 줄 증상>` | 후속과 같음. `fix-in:none`이면 수정 작업자 |

- 같은 ID의 열린 이슈가 있으면 새로 만들지 않고 번호를 재사용한다. 닫힌 같은 ID가 있으면 멈추고 묻는다.
- 본문 틀(모든 절, 모르면 "미확인"): 발견(어디서·언제) / 증상(사용자가 보는 것) / 재현 / 근거(`파일:줄`, 개인정보·토큰을 지운 로그 한 줄) / 원인(추정이면 "추정:") / 영향 범위 / 고칠 방향. 미룬 결정은 결정 세션 보고서 링크와 선택지·권장안을 넣는다. 본문은 저장소 밖 임시 파일로 써서 `--body-file`로 넘긴다. 비밀값·이메일은 넣지 않는다.
- `fix-in` 대상 고르기: 아직 시작하지 않은 단계 중, 결함 파일을 이미 다루거나 같은 영역인 가장 이른 단계. 맞는 단계가 없으면 `fix-in:none`.
- 계획 문서 "막힌 것 / 물을 것"에는 이슈 번호만 적는다(본문은 이슈가 원본).

### 9.3 닫기
- 게이트: 사용자가 "HG <ID> 완료"라고 하면 조정자가 근거(실측 문서 머지, 설정한 환경변수 **이름**, 실기기 확인 항목과 결과)를 확인하고 `gh issue close --comment`로 닫는다. 말만으로 닫지 않는다. 하지 않기로 하면 `--reason "not planned"`, `면제: <사유>`.
- 미룬 결정: 사용자가 "#N 정하자"라고 하거나, blocks 대상이 다음 `ready` 후보가 되면 조정자가 `deferred` 결정 세션을 띄운다. 결정이 나면 결과를 이슈에 코멘트하고 닫는다.
- 후속·버그: PR 본문 `Closes #N`으로 머지 때 닫힌다. `fix-in:none`이면 조정자가 수정 작업자(`fix-spec.md`, 브랜치 `fix/<N>-<slug>`)를 띄운다. 수정 작업자도 TDD·보안 확인·verify·PR을 거치고 같은 머지 조건을 따른다.

### 9.4 빠뜨림 방지 (게이트)
- `gate-check --final`(PR 생성 훅·verify): 계획의 모든 `[HUMAN-GATE]`가 `## HUMAN-GATE 상태` 표에 있고, `남음` 행마다 이슈 번호가 있다. 조정자 검증(`--issues`)은 그 이슈가 실제로 열려 있고 ID·blocks 라벨이 맞는지 본다.
- `issue-check`(PR 생성 훅): PR 본문 `## 사람 확인 필요`, 보안 절 `미룸`, "다음 단계로 넘길 것"의 항목마다 이슈 번호(`#N`)가 있다.
- 조정자 검증: 이 단계로 넘어온 `fix-in:M<N>` 이슈마다 PR 본문에 `Closes #N`이 있거나, 계획 "반영하지 않은 제안과 이유"에 번호와 사유가 있다.
- 결정 세션 `worker_done`에 `답: 나중에`·`후속:`이 있는데 조정자가 이슈를 만들지 않고 넘어가지 않도록, 상황판이 "이슈 없는 미룬 결정"을 `[조정자가 할 일]`에 띄운다.

### 9.5 버그 제보 흐름 (`bug-triage`)
- 메인 세션에 `버그: <증상>`이라고 쓰면(또는 "이상해", "안 돼요"에 "버그 세션을 띄울까요?" 확인 후) 조정자가 직접 조사하지 않고 버그 세션(`--worktree new-child --keep-open`, 탭 `답 필요: 버그: <증상>`)을 띄운다.
- 버그 세션은 증상을 묻고, 재현 테스트로 확인하고, 중복 이슈를 찾고, 버그면 이슈를 만들어 고정 형식(`버그:`, `판정:`(버그 맞음/이미 등록됨/버그 아님/재현 못 함), `이슈:`, `증상:`, `원인:`, `수정 PR:`, `사람 결정 필요:`)으로 보고한다. 제보 원문의 이메일·계정명·비밀값은 가린다.
- 조정자는 판정에 따라 한 줄로 알리고, `fix-in:none`이면 수정 작업자를 띄운다.

## 10. 사람에게 올리는 것 (멈추는 조건)

머지하지 않고 결정 세션으로 올린다. 해당 일과 그 일에 의존하는 일만 멈춘다.
1. 수락 기준(`requirements.md`), core-beliefs, PRD, SECURITY·QUALITY를 바꿔야 할 때
2. 스펙에 없는 동작, 화면 문구, 데이터 보관 기간을 정해야 할 때
3. 보안 경계 변경: risk-scan 탐지, security-reviewer의 "사람이 결정할 것", `미룸` 판정, `(값 확인 필요)` 정책 값
4. 돈·계정·법적 동의: 유료 서비스, 약관 동의, 스토어 제출
5. 사람만 할 수 있는 일: 실기기 확인, 로그인, Mac 빌드(HUMAN-GATE)
6. 막힘: 리뷰 치명 지적이 두 번 고쳐도 남거나, CI가 같은 이유로 세 번 실패
7. 하네스 자체를 바꾸는 PR

그 밖(계획 결함 수정, 리팩터링, 테스트 추가, 의존성 버전 올리기 — 새 의존성 추가는 3번)은 자동으로 머지한다.

## 11. 바꿔야 하는 기존 규칙

| 지금 | 바뀐 뒤 |
|---|---|
| CLAUDE.md "사용자가 지시한 범위 밖 구현은 지시를 받고 시작" | `/main`이 승인된 계획(M1~M5)의 `ready` Task와 후속·버그 이슈를 진행한다. 계획을 새로 쓰거나 범위를 넓히는 것은 여전히 사용자 지시가 필요 |
| CLAUDE.md "요청하기 전에는 커밋하지 않는다" | 작업자는 자기 브랜치에 Task마다 커밋·push·PR. main 머지는 merge.mjs 조건으로만. 일반 세션(작업자 아님)은 지금처럼 요청 전 커밋 안 함 |
| CLAUDE.md "현재 단계" 절 | 삭제. 상태는 `/todo`·상황판이 보여 준다 |
| 계획 "막힌 것 / 물을 것" 본문 | 이슈 번호만 남기고 본문은 이슈로 |
| 메모리 `feedback-wait-before-implementing`, `booting-mvp-project` 진행 로그 | 새 규칙에 맞게 고치고 진행 로그는 줄인다(구현 시) |
| QUALITY.md 1장(커밋 훅 표) | verify.mjs·CI·merge 조건으로 갱신 |
| ADR-0012(plan-cascade 차단) | 새 ADR(0020: 자율 진행 하네스)로 대체 표시 |

## 12. 전환 (지금 있는 작업)

- 하네스는 `harness/autonomous` 브랜치에서 만들고 사람이 머지한다(10장 7번).
- **이미 한 Task 확정**: M1·M2는 Task 구분 없이 PR #1로 들어갔고 체크박스도 일부만 맞다. 하네스 PR에서 빌더가 코드·테스트 이름·커밋으로 완료 Task를 추정해 체크박스를 맞추고, 그 목록을 하네스 PR 본문에 표로 넣는다. 사용자는 하네스 PR을 머지할 때 이 표를 확인한다.
- 본 저장소의 커밋 안 된 변경(ADR-0019, 01-auth 문서, M1·M5 계획)과 워크트리 3곳(M3·M4·M5, 커밋 전)은 하네스 머지 뒤 첫 `/main`에서 각각 브랜치 커밋 → 보안 review/report 소급 → PR로 정리한다. 소급 검토라 "검토 커밋이 feat보다 앞" 규칙은 이 PR들에만 예외로 둔다(PR 본문에 명시).
- 계획 "막힌 것"에 있는 미결 질문(M1 3건, M2 4건, M3·M4·M5)은 하네스 PR에서 `decision-deferred` 이슈로 옮기고, 첫 `/main`에서 결정 세션으로 꺼낸다.

## 13. 빌더에게 맡기는 것
- 각 스크립트의 세부 구현과 테스트(위 명세를 만족하도록).
- risk-scan 패턴의 정확한 정규식과 허용 목록 형식.
- 커버리지 기준 값(현재 측정치 이하, ADR에 기록).
- gitleaks 설정, CI job 나누기.
- 계획 문서에 `Depends on`·`[HUMAN-GATE]` 표시를 넣는 작업(문서 변경이므로 하네스 PR에 포함).
- 라벨 색과 설명.

## 14. 남은 위험
- Orca 사용량: 동시에 도는 작업자 수만큼 늘어난다. 동시 작업자 상한(기본 3)을 둔다.
- 문자열 기반 탐지(risk-scan, 권한 deny, guard-harness)는 우회 가능하다. 마지막 방어선은 security-reviewer와 CI다.
- 자동 머지된 변경이 실기기에서 깨질 수 있다(기기 테스트는 HUMAN-GATE). 단계 완료 판정 Task는 항상 HUMAN-GATE로 둔다.
- 허용 목록이 처음엔 부족해 작업자가 권한 확인에서 자주 멈출 수 있다. 반복 명령을 모아 목록을 늘린다.
