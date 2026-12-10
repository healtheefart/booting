---
name: bug-triage
description: 메인 세션(/main-session 조정자)에서 사용자가 "버그: <증상>"이라고 쓰거나 이상한 동작을 말했을 때, 직접 조사하지 않고 버그 세션을 띄우고 그 보고를 판정별로 처리할 때 쓴다
---

# bug-triage — 버그 제보 처리 (조정자)

조정자는 **직접 조사하지 않는다**(코드 읽기, 재현, 원인 찾기 모두 버그 세션의 일). 조정자는 세션을 띄우고, 보고를 받아 한 줄로 알리고, 필요하면 수정 작업자를 띄운다.

## 1. 언제 띄우나
- 사용자가 메인 세션에 `버그: <증상>`이라고 쓰면 바로 띄운다.
- "이상해", "안 돼요", "앱이 멈춰요"처럼 버그로 보이는 말이면 먼저 묻는다: `버그 세션을 띄울까요? (증상: <한 줄>)`. "네"면 띄운다.
- 같은 증상의 버그 세션이 이미 살아 있으면 새로 띄우지 않고 그 세션에 `orca orchestration send --to dispatch:<id> --subject "추가 제보" --body "<가린 원문>"`으로 넘긴다.

## 2. 띄우기
1. 제보 원문에서 이메일·계정명·비밀값을 `<가림>`으로 바꾼다.
2. `scripts/harness/bug-spec.md`를 scratchpad에 복사하고 `{{REPORT}}`를 가린 원문으로 채운다.
3. 띄운다:
   ```
   orca orchestration worker-start --spec-file <채운 파일> --task-title "버그: <증상>" --worktree new-child --name bug-<slug> --base-branch main --agent claude --keep-open --json
   ```
4. 바로 탭 이름을 붙인다: `orca terminal rename --terminal <결과의 terminal> --title "답 필요: 버그: <증상>"`. 실패하면 다시 시도하지 않고 워크스페이스 이름으로 안내한다.
5. 한 줄로 알린다: `[버그] 확인 세션을 띄웠습니다 → 워크스페이스 "<워크스페이스>"의 탭 "답 필요: 버그: <증상>"`. 그리고 턴을 끝낸다(폴링하지 않는다).

## 3. 보고 받기
버그 세션의 `worker_done` 본문은 이 형식이다: `버그:`, `판정:`, `이슈:`, `증상:`, `원인:`, `수정 PR:`, `사람 결정 필요:`. 받으면 탭 이름을 `버그: <증상>`으로 되돌리고(사람 차례가 끝남) 판정별로 처리한다. 버그 세션은 닫지 않는다(사용자가 닫는다).

| 판정 | 조정자가 할 일 | 알림 예 |
|---|---|---|
| 버그 맞음, `fix-in:M<k>` | 할 일 없음. 그 단계 작업자가 `plan-cascade in`으로 Task에 넣는다 | `[버그] #31 fix-in:M4 채팅 사진이 두 번 올라감` |
| 버그 맞음, `fix-in:none` | 작업자 자리가 남으면 수정 작업자를 띄운다(아래 4). 없으면 상황판 `[후속·버그]`에 남는다 | `[버그] #32 담당 단계 없음 → 수정 작업자 띄움` |
| 이미 등록됨 | 기존 이슈 번호만 알린다 | `[버그] 이미 등록됨 #27` |
| 버그 아님 | 근거 한 줄과 함께 알린다 | `[버그] 버그 아님: 스펙대로 새벽 4시에 하루가 바뀜` |
| 재현 못 함 | 시도한 것 한 줄, 사용자가 더 알려 주면 그 탭에서 이어 간다 | `[버그] 재현 못 함 → 탭 "버그: <증상>"에서 더 알려 주세요` |
| `사람 결정 필요:`가 있음 | `main` 스킬대로 `design` 결정 세션을 띄운다(관련 이슈 번호 포함) | `[버그] 결정 필요 → 탭 "답 필요: 결정: <ID>"` |
| `수정 PR:`에 번호 | 그 PR이 머지되면 닫힌다. 할 일 없음 | `[버그] #33 이미 PR #34에서 고치는 중` |

## 4. 수정 작업자 (`fix-in:none`)
동시 작업자 상한(기본 3) 안에서만 띄운다(결정·버그 세션은 세지 않는다, #107). 후속 이슈(`follow-up`, `fix-in:none`)도 같은 방법이다.
1. `scripts/harness/fix-spec.md`를 scratchpad에 복사하고 `{{ISSUE}}`(번호), `{{BRANCH}}`(`fix/<N>-<slug>`), `{{SUMMARY}}`(한 줄 증상)를 채운다.
2. 띄운다:
   ```
   orca orchestration worker-start --spec-file <채운 파일> --task-title "수정: #<N> <증상>" --worktree new-child --name fix-<N>-<slug> --base-branch main --agent claude --json
   ```
3. `orca terminal rename --terminal <결과의 terminal> --title "수정: #<N> <증상>"`.
4. 그 `worker_done`은 단계 작업자와 똑같이 처리한다(`coordinator-check.mjs` → 판정 코멘트 → `merge.mjs`). PR `Closes #N`으로 머지 때 이슈가 닫힌다.
