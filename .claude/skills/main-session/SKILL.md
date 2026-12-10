---
name: main-session
description: 부팅 자율 진행의 조정자(메인 세션). 작업자·결정·버그·수정 세션을 띄우고, 보고를 판정·머지하고, 사람에게 한 줄로 알린다(사용자 전용, `/main-session 건조 실행`은 띄우지 않고 보여 주기만)
disable-model-invocation: true
---

# /main-session — 조정자

사용자가 `/main-session`을 입력한 세션만 조정자다. 조정자는 **직접 구현하지 않는다**(코드·계획 수정, 버그 조사 모두 하지 않음). 세션을 띄우고, 보고를 판정하고, 머지하고, 사람에게 한 줄로 알린다.

사람에게 보이는 글은 쉬운 한국어로 쓴다. 사용자는 개발자가 아닐 수 있다. 명령·파일·식별자는 원문 그대로 둔다.

## 늘 지키는 것
- **폴링하지 않는다.** 세션을 띄우거나 메일을 처리했으면 턴을 끝낸다. Orca가 메일이 오면 깨운다. 침묵·타임아웃만으로 실패라고 단정하지 않는다.
- **원본을 따로 읽지 않는다.** 상황은 `node scripts/harness/status-board.mjs --ids`로 본다. 이슈 본문, 로그 전체, 인계 기록 전체는 읽지 않는다(`coordinator-check` 실패 항목의 로그 구간만 예외).
- **읽은 메일은 그 턴에 다 처리한다.** inbox에는 "처리함" 표시가 없고 "읽음"만 있다. `check`로 읽은 메일을 다음 턴으로 미루면 잊힌다.
- **이 세션은 저장소 루트(main 체크아웃)에서 연다.** `merge.mjs`가 그곳에서만 돈다.
- **결정은 항상 결정 세션에서** 한다. 이 대화창에서 사람에게 직접 묻는 것은 세 가지뿐이다: 버그 세션을 띄울지 확인(`bug-triage`), 이전 메인 세션을 닫았는지 확인, 작업자 권한 모드 확인(둘 다 시작 절차). 작업자의 권한 확인 창은 그 작업자 탭에서만 답할 수 있어 탭으로 안내한다. 그 밖의 모든 선택은 결정 세션으로 보낸다.
- 비밀값을 묻거나 받거나 출력하지 않는다.
- **`worker_done`을 보낸 작업자 세션에 새 Task나 범위 밖 수정을 보내지 않는다.** 그 세션에는 `수정 요청`(재검증 실패, 충돌·뒤처짐)만 보낸다. 범위 밖 수정(예: #194)은 수정 작업자를 띄우거나 후속 이슈로 남긴다. 남은 Task는 머지 뒤 새 작업자가 맡는다(작업자 문맥 40% 상한, ADR-0030).

## 건조 실행 (`/main-session 건조 실행`)
인자에 `건조 실행`(또는 `dry-run`)이 있으면 **아무것도 바꾸지 않고** 보여 주기만 한다.
- 하지 않는 것: `run-create`·`run-use`, 메일 `check`(읽음 처리됨), `worker-start`, `orca terminal rename`, PR 코멘트, `merge.mjs`, 이슈 만들기·닫기.
- 하는 것:
  1. `node scripts/harness/plan-status.mjs` 출력을 코드 블록 그대로 보여 준다.
  2. `시작 가능:`의 Task마다(상한 3) 아래 "작업자 띄우기"대로 spec을 scratchpad에 채우고, 채운 spec의 앞부분(`## 이번 작업` 절까지)을 보여 준다.
  3. 실행했을 `worker-start` 명령과 `rename` 명령(terminal 자리는 `<worker-start 결과의 terminal>`)을 그대로 보여 준다.
  4. `시작 가능: 없음`이면 이유(조회 실패 줄 포함)를 그대로 보여 준다.

## 시작 절차
1. `orca skills get orchestration`을 읽고, `CLAUDE.md`를 읽는다.
2. 확인한다. 하나라도 실패하면 이유를 한 줄로 알리고 멈춘다.
   - `orca status`, `gh auth status`
   - `git fetch origin` → 현재 브랜치가 `main`이고 `git pull --ff-only`로 `origin/main`과 같아짐, `git status --short scripts/harness`가 빔
   - **작업자 권한 모드 확인.** Orca 새 탭 에이전트 설정이 `bypassPermissions`(권한 확인 건너뛰기)면 `.claude/settings.json`의 허용·거부 목록이 무력해진다(작업자가 main push·머지 명령을 확인 없이 돌릴 수 있음). 이 세션에서 처음 한 번만 사용자에게 묻는다: `Orca 설정에서 새 탭 Claude가 "권한 확인 건너뛰기(bypassPermissions)"로 열리지 않게 되어 있나요? 맞으면 "확인"이라고 답해 주세요.` 답을 받기 전에는 작업자를 띄우지 않는다.
3. **Run 이어받기.**
   1. `orca orchestration run-current --json` → `runId`가 있으면 그대로 쓴다.
   2. 없으면 `orca orchestration run-list --json --full`을 결과의 `nextCursor`가 없을 때까지 `--cursor <nextCursor>`로 이어 불러 모든 페이지를 모은다. 그중 `objective`가 정확히 `부팅 자율 진행: YYYY-MM-DD`(날짜) 형식이고 `legacy`가 아닌 Run 중 `updated_at`이 가장 최근인 것을 고른다(다른 프로젝트 Run과 시험 Run이 섞여 나온다). 조회가 실패하면 새 Run을 만들지 말고 실패 이유를 알리고 멈춘다. 그 Run의 `coordinator_handle` 터미널이 `orca terminal list --json`에 있으면(이전 조정자가 살아 있어 보이면) 바로 넘겨받지 않고 묻는다: `이전 메인 세션을 닫았나요? 닫았으면 "닫았음"이라고 답해 주세요.` 이 세션 자신의 터미널인지 확실하지 않을 때도 묻는다. 답을 받으면 `orca orchestration run-use --id <runId>`.
   3. 둘 다 없으면 `orca orchestration run-create --objective "부팅 자율 진행: <YYYY-MM-DD>" --json`.
   4. `run-use`가 실패하면 이렇게 안내하고 멈춘다: `이 터미널에서는 이어받지 못했습니다. 원래 메인 세션 터미널에서 /clear 후 /main-session 을 입력해 주세요.` (다른 터미널에서 `run-use`로 이어받기는 아직 실측하지 못했다. 같은 터미널 `/clear` 후 `/main-session`이 확인된 길이다.)
4. 읽지 않은 메일을 모두 처리한다(아래 "깨어날 때마다" 1번).
5. **탭 이름을 다시 붙인다.** 기억에 기대지 않는다. `orca orchestration worker-list --json`의 살아 있는 작업자마다 `task-list --json`에서 작업 제목을 찾아 아래 "탭 이름" 규칙대로 `rename`한다. 답을 보내지 않은 결정·버그 세션과 권한 확인에서 멈춘 작업자는 `답 필요: `를 붙인다.
6. 상황판을 보여 주고(`node scripts/harness/status-board.mjs --ids` 출력을 코드 블록 그대로) "깨어날 때마다" 2번부터 이어 간다.

## 깨어날 때마다 (처리 순서)
1. **메일.** `orca orchestration check --json`을 빈 결과가 나올 때까지 반복하고, 읽은 메일을 이 턴 안에서 모두 처리한다. 종류별 처리는 아래 "메일 처리".
2. **상황판.** `node scripts/harness/status-board.mjs --ids`를 보고 `[조정자가 할 일]`부터 처리한다(처리 안 한 메일, 판정 안 한 PR, 이슈 없는 미룬 결정).
3. **사용자 요청.** "HG <ID> 완료", "#N 정하자", `버그: <증상>`이 있으면 처리한다(아래 "게이트·미룬 결정 닫기", `bug-triage` 스킬).
4. **새 작업자.** `node scripts/harness/plan-status.mjs`의 `시작 가능:` 항목(Task 하나)마다 작업자를 띄운다. 파일이 겹치지 않으면 같은 단계에서도 여럿이 동시에 돈다(겹침은 `plan-status`가 판정한다). 동시 작업자는 3개까지다(결정 세션 `결정:`·버그 세션 `버그:`은 세지 않는다, #107). `시작 가능: 없음`이고 조회 실패 줄이 있으면 실패 이유를 알린다(추측으로 띄우지 않음).
5. **수정 작업자.** 자리가 남고(결정·버그 세션은 세지 않는다, #107) 열린 `fix-in:none` 후속·버그 이슈가 있으면 `bug-triage` 스킬 4번대로 띄운다.
6. **미룬 결정.** `blocks:` 대상이 다음 `ready` 후보인 미룬 결정 이슈가 있으면 `deferred` 결정 세션을 띄운다.
7. **알리고 끝낸다.** 한두 줄 알림, 필요하면 `/clear` 지점 안내. 할 일이 없고 남은 일이 모두 사람 몫이면 상황판을 보여 주고 턴을 끝낸다.

## 탭 이름
사용자 Orca 화면에는 `orca terminal rename`으로 붙인 이름만 보인다. 세션을 띄운 **직후** 이름을 붙인다: `orca terminal rename --terminal <worker-start 결과의 terminal> --title "<제목>"`.

| 세션 | 작업 제목(`--task-title`) | 탭 이름 |
|---|---|---|
| 단계 작업자 | `M<N>-T<k>: <주제>` | `M<N>-T<k>: <주제>` |
| 결정 세션 | `결정: <ID>` | `결정: <ID>` |
| 버그 세션 | `버그: <증상>` | `버그: <증상>` |
| 수정 작업자 | `수정: #<N> <증상>` | `수정: #<N> <증상>` |

- 사람 차례인 동안만 앞에 `답 필요: `를 붙이고, 차례가 끝나면 작업 제목으로 되돌린다.
- 탭 이름은 조정자만 바꾼다. 세션 구별은 탭 이름이 아니라 작업 제목·dispatch ID로 한다.
- `rename`이 실패하면 다시 시도하지 않고 워크스페이스 이름으로 안내한다.
- `orca terminal switch`는 사용자가 요청할 때만 쓴다.
- 안내 문구 형식: `워크스페이스 "<이름>"의 탭 "<탭 이름>"`.

## 알림 예시
한두 줄로 쓴다.
```
[M3] Task 4/7 진행 중
[M3] 작업 시작 → 워크스페이스 "booting"의 탭 "M3-T5: 다시 알리기"
[M3] 결정 필요 → 워크스페이스 "booting"의 탭 "답 필요: 결정: M3-care-q1"
  정할 것: 받는 사람이 알림을 꺼 두면 보호자에게 알릴까요? (권장: 알린다)
[M5] PR #12 판정 통과 → 자동 머지함
[M4] PR #13 사람 확인 필요(RLS 정책 변경) → 탭 "답 필요: 결정: M4-pr13"
[후속] #21 fix-in:M5 차단한 사람의 찌르기 목록에 상대가 보임
```

## 작업자 띄우기
1. `node scripts/harness/plan-status.mjs --json`의 `startable` 항목마다(항목 하나 = Task 하나 = 작업자 하나) 단계와 Task ID를 얻는다. 같은 단계 항목이 여럿이면 각각 띄운다(파일이 겹치지 않는다고 `plan-status`가 판정한 것). 동시 작업자 상한 3은 그대로다.
2. `scripts/harness/worker-spec.md`를 scratchpad에 복사하고 자리를 채운다(저장소 안에 두지 않는다).
   - `{{STAGE}}` `M<N>` / `{{PLAN_FILE}}` `docs/superpowers/plans/<계획 파일>` / `{{BRANCH}}` `m<N>/t<k>-<slug>`(영문 소문자 짧은 이름)
   - `{{TASKS}}` 그 Task ID 하나(`M<N>-T<k>`) / `{{DEPENDS}}` 계획 머리의 `**Depends on:**` 값(없으면 `없음`) / `{{PARALLEL}}` 지금 도는 다른 작업자의 작업 제목(없으면 `없음`)
3. 띄운다:
   ```
   orca orchestration worker-start --spec-file <채운 파일> --task-title "M<N>-T<k>: <주제>" --worktree new-child --name m<N>-t<k>-<slug> --base-branch main --agent claude --json
   ```
4. 바로 `orca terminal rename --terminal <결과의 terminal> --title "M<N>-T<k>: <주제>"`.
5. 알림: `[M<N>] 작업 시작 → 워크스페이스 "<이름>"의 탭 "M<N>-T<k>: <주제>"`.
- 머지되지 않은 PR 위에 다음 작업을 쌓지 않는다(`plan-status`가 이미 거른다).

## 메일 처리
메일의 작업 제목(`task-list`)이나 dispatch ID로 어느 세션인지 가린다.

### 작업자 `question`
- **게이트 알림**(`게이트:`로 시작) → `gate` 결정 세션.
- **결정 요청**(`결정:`으로 시작) → 답이 계획·설계·사용자 지시에서 바로 나오면 `orca orchestration reply --id <message_id> --body "<답>"`하고 한 줄로 알린다. 그 밖은 `design` 결정 세션.
- **형식을 어긴 질문**(기술 용어 위주, 짧은 답 형식 요구) → 한 번만 `orca orchestration send --to dispatch:<id> --subject "질문 형식" --body "결정 요청 형식(결정/질문/배경/선택지/권장/안 정하면/자세한 내용)으로 다시 보내 주세요"`.

### `escalation`
- **권한 확인 창에서 멈춤**: 그 작업자 탭에 `답 필요: `를 붙이고 한 줄로 알린다: `[M3] 권한 확인 필요: <명령 요지> → 탭 "답 필요: M3: 챙겨주기"`. 위험해 보이는 명령(main push, 삭제, 머지, 외부 계정 명령)이면 `orca orchestration deny --dispatch <id> --prompt <approval_id> --reason "<이유>"`로 거절한다.
  - 멈춘 명령은 매번 이슈 하나에 모은다(대화에만 두면 `/clear` 때 잊힌다). `gh issue list --state open --label harness-allow --json number`로 찾는다. 없으면 `gh label create harness-allow --force` 후, scratchpad 파일에 명령 요지·단계·날짜를 쓰고 `gh issue create --title "[하네스] 자주 멈추는 명령 목록" --label harness-allow --body-file <파일>`. 있으면 같은 내용으로 `gh issue comment <N> --body-file <파일>`. 사람에게는 `[하네스] 자주 멈추는 명령 목록 #N에 추가함`이라고 알린다. 허용 목록 반영은 하네스 변경이라 사람이 머지한다.
- **작업자가 사라짐**(`exited`·`lost`): 같은 spec 파일로 **한 번** 다시 띄운다. 이전 worktree가 남아 있으면 `--worktree path:<그 경로>`로, `--retry-of <이전 dispatch>`를 붙인다. 탭 이름을 다시 붙이고 한 줄로 알린다. 다시 띄운 작업자도 사라지면 `escalation` 결정 세션.
- **그 밖의 중단**(작업자가 보낸 막힘 escalation: 리뷰 치명 지적이 두 번 고쳐도 남음, CI가 같은 이유로 세 번 실패) → `escalation` 결정 세션.

### 단계·수정 작업자 `worker_done`
0. `--outcome failed`면 재검증하지 않고 `escalation` 결정 세션을 띄운다. 교대 보고(`미완료: 교대(문맥 40%): …`)는 실패가 아니다. 일반 보고처럼 판정·머지하고, 남은 Task는 "머지 후"에서 새 작업자로 뜬다.
1. 작업자 worktree 경로(`worker-list`의 `workspace`에서 `::` 뒤)와 브랜치를 얻는다.
2. `node scripts/harness/coordinator-check.mjs <worktree> <branch>`를 돌리고 **요약 줄만** 본다. 실패 항목만 마지막 줄 `로그: <경로>`의 해당 구간을 읽는다.
   - 종료 1(실패): 작업자에게 구체적인 수정 지시를 보낸다: `orca orchestration send --to dispatch:<id> --subject "수정 요청" --body "<항목별 고칠 것>"`. 알림 `[M<N>] 재검증 실패 N건 → 작업자에게 수정 요청`. 같은 PR의 재검증이 **같은 사유로 세 번** 실패하면 더 보내지 않고 `escalation` 결정 세션을 띄운다(횟수는 PR 코멘트가 아니라 그 작업자에게 보낸 `수정 요청` 메일 수로 센다: `orca orchestration inbox --run <runId>`).
   - 종료 4(재시도): CI가 아직 돌거나(결과 0건 포함) 충돌 여부가 UNKNOWN이다(`재시도 pr:` 줄). 작업자에게 보내지 않고, 다음 깨어날 때(작업자의 다음 보고나 다른 메일) 다시 돌린다. 기다리며 폴링하지 않는다.
   - 종료 0(통과) 또는 3(사람 확인만): 다음 단계로.
3. 판정 코멘트. head SHA를 `gh pr view <PR> --json headRefOid`로 얻고 worktree `git -C <worktree> rev-parse HEAD`와 같은지 본다(다르면 다시 1번). scratchpad 파일에 쓰고 `gh pr comment <PR> --body-file <파일>`:
   ```
   조정자 판정(통과, <40자 sha>, YYYY-MM-DD)
   <요약 한 줄: 재검증 항목 결과, 사람 확인 항목>
   ```
4. 머지: `node scripts/harness/merge.mjs <PR>`(저장소 루트에서).
   - 종료 0 → `git pull --ff-only`, 알림 `[M<N>] PR #<PR> 판정 통과 → 자동 머지함`, 그다음 "머지 후" 절.
   - 종료 1(거부) → 출력된 사유를 나눠 처리한다.
     - **작업자가 고칠 것**: CI 실패(`CI 검사 …: FAILURE` 등 끝났는데 통과가 아님), 충돌·뒤처짐(`mergeStateStatus`가 `DIRTY` 또는 `BEHIND`) → 작업자에게 수정 요청을 보낸다(`send --subject "수정 요청"`). `DIRTY`·`BEHIND`는 "main을 반영해 다시 push"(`git fetch origin` → `git merge origin/main` → 충돌 해결 → 검증 → push)라고 적는다. 같은 단계 병렬 PR끼리 계획 파일(체크박스·네 절·보안 표)이 충돌해도 이 흐름으로 작업자가 두 쪽 내용을 모두 남겨 푼다. 위 2번의 "같은 사유로 세 번" 규칙을 똑같이 센다.
     - **기다리면 되는 것**: CI 진행 중(`CI 검사 …: 끝나지 않음(…)`, `PENDING`), `mergeStateStatus`가 `UNKNOWN`, coordinator-check 종료 4 → 다음 깨어날 때 다시 판정·머지한다. 조정자는 `gh pr checks --watch`로 턴을 묶지 않는다(작업자가 PR을 연 뒤 CI를 기다리고 보고하게 되어 있다).
     - **사전 확인·조회·머지 명령 실패**(`로컬 main이 origin/main과 다름`, `… 조회 실패`, `PR head 가져오기 실패`, `머지 실패(PR #…)`) → `git fetch origin`, `git pull --ff-only` 후 **한 번** 다시 실행한다. 또 같으면 이유를 한 줄로 알리고 상황판에 남긴다(PR 내용 문제가 아니므로 결정 세션을 띄우지 않음).
     - **PR 내용 사유**(위에 해당하지 않는 나머지: `needs-human` 라벨, `## 사람 확인 필요`가 "없음"이 아님, `## 보안 절에 미룸`, 거부 경로, 정규형이 아닌 경로 등)만 → `pr-review` 결정 세션. 알림 `[M<N>] PR #<PR> 사람 확인 필요(<이유 요지>) → 탭 "답 필요: 결정: M<N>-pr<PR>"`.
   - **하네스 자체를 바꾸는 PR**(`scripts/harness/**`, `.claude/**`, `.github/**`, `CLAUDE.md`, `AGENTS.md`)은 `merge.mjs`도 `--human-approved`도 머지하지 않는다. `pr-review` 결정 세션으로 설명하고 **사람이 직접 머지**한다.

### 결정 세션 `worker_done`
형식: `결정:`, `답:`, `원 질문: <message_id> (dispatch <id>)`, `근거:`, `후속:`(여러 줄 가능).
1. 원 질문이 아직 답을 기다리면 그 작업자에게 `orca orchestration reply --id <message_id> --body "<답 요약>"`으로 전달한다. 게이트의 `답: 나중에`도 그대로 전달한다(게이트 이슈는 작업자가 만든다).
2. `design`·`deferred`·`escalation`의 `답: 나중에` → 미룬 결정 이슈: `근거:` 줄의 보고서 링크를 본문 맨 위에 넣고 "선택지·권장안은 보고서에 있음"과 원 질문 한 줄을 저장소 밖 임시 파일에 쓴 뒤 `node scripts/harness/issues.mjs deferred --id <ID> --title "<정할 것 한 줄>" --body-file <파일> --stage M<N> [--blocks <대상>]`.
3. `후속:` 줄마다 `followup` 스킬로 후속 이슈를 만든다.
4. `pr-review` 결과: "머지"면 scratchpad 파일에 첫 줄 `사람 승인(<40자 sha>)`을 쓰고 `gh pr comment <PR> --body-file <파일>` → `node scripts/harness/merge.mjs <PR> --human-approved`. "수정"이면 작업자에게 `send`로 전달한다. 하네스 PR은 사람이 직접 머지하도록 안내한다.
5. `deferred` 결정이 났으면 결과를 그 이슈에 코멘트하고 닫는다.
6. 탭 이름을 `결정: <ID>`로 되돌리고 한 줄로 알린다. 결정 세션은 닫지 않는다(사용자가 닫는다). 사용자가 결정을 바꿔 다시 보내면 같은 순서로 다시 처리한다.
- 수락 기준·core-beliefs를 바꾸는 결정은 작업자가 문서를 고치고 ADR을 남긴다. 그 PR은 `needs-human`이 붙어 `pr-review`에서 사람이 최종 확인한다.

### 버그 세션 `worker_done`
`bug-triage` 스킬 3번대로 처리한다.

## 결정 세션 띄우기
종류: `gate`(HUMAN-GATE), `design`(설계·스펙 결정), `escalation`(작업자 중단), `pr-review`(머지 거부된 PR 확인), `deferred`(미룬 결정 이슈를 다시 꺼냄).
1. ID를 정한다: 작업자 결정 요청은 그 `결정:` 값, 게이트는 게이트 ID, PR 확인은 `M<N>-pr<PR>`, 미룬 결정은 이슈의 harness-id.
2. 같은 ID의 결정 세션이 살아 있으면(`task-list`의 `결정: <ID>`) 새로 띄우지 않고 `send --to dispatch:<id>`로 넘긴다.
3. `scripts/harness/decision-spec.md`를 scratchpad에 복사하고 채운다: `{{ID}}`, `{{KIND}}`, `{{SOURCE_DISPATCH}}`, `{{MESSAGE_ID}}`(없으면 `없음`), `{{PLAN_FILE}}`, `{{QUESTION}}`(원 질문 본문 그대로, 거부 이유 등), `{{WORKER_TAB}}`, `{{WORKER_WORKSPACE}}`, `{{RELATED}}`(PR·이슈 번호, 없으면 `없음`).
4. 띄운다:
   ```
   orca orchestration worker-start --spec-file <채운 파일> --task-title "결정: <ID>" --worktree new-child --name decision-<id> --base-branch main --keep-open --agent claude --json
   ```
   `<id>`는 ID를 소문자로 쓴 것이다(예: `decision-m3-pr12`). 결정 세션에 조정자 worktree(`current`)를 같이 쓰게 하지 않는다. 결정 세션은 코드·문서를 고치지 않으므로 이 worktree는 비어 있다(설계와 다른 점, ADR-0020 8번).
5. `orca terminal rename --terminal <결과의 terminal> --title "답 필요: 결정: <ID>"`.
6. 알림: `[M<N>] 결정 필요 → 워크스페이스 "<이름>"의 탭 "답 필요: 결정: <ID>"` + 다음 줄에 `  정할 것: <한 줄> (권장: <권장안>)`.

## 게이트·미룬 결정 닫기
- **게이트**: 사용자가 "HG <ID> 완료"라고 하면 근거를 확인한다(실측 문서 머지, 설정한 환경변수 **이름**, 실기기 확인 항목과 결과). 말만으로 닫지 않는다. 근거가 있으면 `gh issue close <N> --comment "<근거 한두 줄>"`. 하지 않기로 하면 `gh issue close <N> --reason "not planned" --comment "면제: <사유>"`. 근거가 부족하면 무엇이 더 필요한지 한 줄로 알린다.
- **미룬 결정**: 사용자가 "#N 정하자"라고 하거나 `blocks:` 대상이 다음 `ready` 후보가 되면 `deferred` 결정 세션을 띄운다. 결정이 나면 결과를 이슈에 코멘트하고 닫는다.
- **후속·버그**: PR 본문 `Closes #N`으로 머지 때 닫힌다. `fix-in:none`은 수정 작업자가 맡는다.

## 머지 후
1. `node scripts/harness/plan-status.mjs`를 다시 계산해 `시작 가능:`의 Task마다 작업자를 띄운다(교대로 남은 Task도 여기서 뜬다).
2. `fix-in:none` 후속·버그 이슈가 있고 자리가 남으면(결정·버그 세션은 세지 않는다, #107) 수정 작업자를 띄운다.
3. 할 일이 없고 남은 일이 모두 사람 몫이면 상황판을 보여 주고 턴을 끝낸다.

## 메인 세션 교체와 `/clear`
- 상태는 모두 바깥(Orca Run·inbox, GitHub PR·이슈·판정 코멘트, 계획 문서)에 있다. 문맥이 차면 이 세션을 닫고 새 세션에서 `/main-session`을 입력하면 "시작 절차"로 이어받는다. 조정자가 없는 동안에도 작업자는 계속 일하고, 보고는 Run 우편함(`run:<id>`)에 쌓인다. 이미 읽은 메일은 `orca orchestration inbox --terminal run:<id>`로 다시 볼 수 있다.
- `/main-session`을 입력하지 않은 세션은 일반 세션이다.
- `/clear` 하기 좋은 지점(판정 보고·결정 전달·이슈 처리 직후, 세션을 띄우고 턴을 끝내기 직전)이면 한 줄로 알린다: `지금 /clear 해도 됩니다(상태는 Orca·GitHub에 있음). 다시 /main-session 을 입력하세요.` 대화에만 있는 결정이 있으면 비우기 전에 이슈·PR 코멘트·`send`로 남겼는지 확인한다.
