# 활동 소식 알림 따로 끄기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**단계:** M9
**상태:** 진행 전
**Depends on:** M6, M8-T2

**Goal:** 활동 소식 푸시를 채팅 알림과 따로, 방마다와 내 설정(앱 전체)에서 켜고 끌 수 있게 한다(CHAT-R18).

**Architecture:** DB가 받는 사람을 판정한다(원칙 7). 방마다 설정은 `group_members.activity_muted`(본인 행만 RPC로 바꿈), 앱 전체 설정은 #225(M8-T2)가 만든 `profiles.notify_*` 옆의 `profiles.notify_activity`다. 활동 소식 `push_outbox` 행을 넣는 트리거 `messages_after_insert_push`의 activity 분기만 `chat_muted` 대신 두 설정을 본다. 앱은 그룹 정보 화면에 스위치 하나, 내 설정 알림 묶음에 스위치 하나를 더한다.

**Tech Stack:** Supabase(Postgres, RLS, security definer RPC), `test:db`(PGlite + jest), Expo(React Native, TypeScript), TanStack Query, jest-expo.

**Spec:** `docs/superpowers/specs/2026-12-03-activity-mute-design.md`(승인 2026-12-03). 수락 기준 원본: `docs/specs/03-chat/requirements.md` CHAT-R10·R14·R18. 결정: `docs/design-docs/decisions/ADR-0034-activity-mute.md`. 함께 읽을 것: #225 계획 `docs/superpowers/plans/2026-12-03-care-options.md` Task 2(알림 종류별 설정).

## Global Constraints
- 기본값: 방마다 활동 소식 알림 켜짐(`activity_muted = false`), 내 설정 활동 소식 알림 켜짐(`notify_activity = true`).
- 보내는 조건: `not activity_muted` **and** `notify_activity`. 기존 조건(현재 멤버, 기록한 사람 제외, 차단 제외, 신고로 숨긴 기록 제외)은 그대로.
- `chat_muted`는 활동 소식 대상 계산에 쓰지 않는다. 채팅 메시지(text·image) 분기는 바꾸지 않는다.
- 옮기기: 마이그레이션에서 `update group_members set activity_muted = true where chat_muted`.
- 화면 이름: "활동 소식 알림"(용어집). "알림 꺼짐" 표시(CHAT-R17)는 `chat_muted`만 본다.
- 새 함수는 `security definer`, `set search_path = ''`, `revoke ... from public, anon`, `grant ... to authenticated`(기존 `set_chat_muted`와 같음).
- 트리거·함수를 고칠 때는 최신 정의를 복사해서 고친다(`grep -ln "messages_after_insert_push" supabase/migrations` 중 가장 뒤 파일. M8 이전 기준 `20261123000416_chat_images.sql`).

## Review Focus
- 채팅 알림만 끈 사람(`chat_muted = true`, `activity_muted = false`)은 활동 소식 푸시를 **받는다**: 옛 조건이 남으면 조용히 안 간다. → Task 1 테스트.
- 이미 채팅 알림을 꺼 둔 사람은 옮긴 뒤에도 활동 소식이 오지 않는다. → Task 1 옮기기 테스트.
- 다른 사람의 `activity_muted`를 바꾸지 못한다(남의 알림을 몰래 끄기). → Task 1 테스트.
- 나간 그룹이나 남의 그룹 id로 `set_activity_muted`를 부르면 아무 행도 바뀌지 않거나 거부된다. → Task 1 테스트.
- 스위치를 바꾸다 실패하면 원래 값으로 돌아가고 안내가 뜬다(꺼졌다고 믿었는데 켜져 있는 상태 방지). → Task 2 테스트.

---

### Task 1: 활동 소식 알림 설정 DB(CHAT-R14·R18)

**Depends on:** M6, M8-T2

**Files:**
- Create: `supabase/migrations/20261123000901_activity_mute.sql`, `supabase/tests/activity-mute.test.ts`
- Modify: `supabase/tests/push-outbox.test.ts`(`CHAT-R10: chat_muted 멤버는 chat·activity 행 없음`을 채팅 행만 보도록 이름·단언 고침), `docs/generated/db-schema.md`(다시 생성), `src/lib/database.types.ts`(다시 생성)

**Interfaces:**
- Consumes: M8-T2의 `profiles.notify_chat|notify_challenge|notify_note`, `public.push_allowed(p_user uuid, p_kind text) returns boolean`, `public.set_notify_settings(p_chat boolean, p_challenge boolean, p_note boolean) returns void`. 이름이 다르면 머지된 M8-T2를 따른다(계획 결함으로 고침).
- Produces:
  - `group_members.activity_muted boolean not null default false`
  - `public.set_activity_muted(p_group_id uuid, p_muted boolean) returns void` — 본인(`auth.uid()`)의 현재 멤버 행만 바꾼다. 로그인 안 했으면 `P0001 not_authenticated`.
  - `profiles.notify_activity boolean not null default true`, `push_allowed(u, 'activity')` → `notify_activity`
  - `public.set_notify_settings(p_chat boolean, p_challenge boolean, p_note boolean, p_activity boolean) returns void`(3인자 판은 drop하고 4인자로 바꿈. 앱 호출부는 Task 2에서 고침)

- [ ] **Step 1: 실패 테스트** `supabase/tests/activity-mute.test.ts`(기존 `push-outbox.test.ts`의 그룹·기록 만들기 도우미를 따라 씀):
  - `CHAT-R18: 기본은 activity_muted false, notify_activity true`
  - `CHAT-R18: activity_muted 멤버에게는 activity 행이 없고 같은 그룹 다른 멤버에게는 있다`
  - `CHAT-R18: notify_activity false인 사람에게는 어느 그룹의 activity 행도 없다`
  - `CHAT-R18: chat_muted만 켠 멤버는 activity 행을 받고 chat 행은 받지 않는다`
  - `CHAT-R18: activity_muted 멤버도 chat 행은 받는다`
  - `CHAT-R18: 옮기기 - 마이그레이션 전 chat_muted true였던 행은 activity_muted true`(마이그레이션 SQL의 update 문을 테스트 안에서 다시 실행해 확인하거나, 마이그레이션 적용 전 행을 만들 수 있는 도우미가 있으면 그것을 씀)
  - `CHAT-R18: set_activity_muted는 본인 행만 바꾼다`(다른 사람 행은 그대로)
  - `CHAT-R18: 멤버가 아닌 그룹 id로 set_activity_muted를 불러도 아무 행도 바뀌지 않는다`
  - `CHAT-R18: anon은 set_activity_muted를 실행할 수 없다`
  - `SOC-R15: set_notify_settings 4인자로 notify_activity를 바꾼다`
- [ ] **Step 2:** `npm run test:db -- activity-mute` → FAIL(칼럼·함수 없음).
- [ ] **Step 3:** `20261123000901_activity_mute.sql` 작성: 칼럼 두 개, 옮기기 update, `set_activity_muted`(`set_chat_muted` 본문을 따라 씀), `push_allowed`에 `'activity'` 분기, `set_notify_settings` 4인자, `messages_after_insert_push`의 activity 분기 조건을 `and not m.activity_muted and public.push_allowed(m.user_id, 'activity')`로(그 분기의 `not m.chat_muted`는 뺌). `group_members` update 권한은 RPC로만(02-groups 정책 그대로, 칼럼 update grant를 새로 주지 않음).
- [ ] **Step 4:** `push-outbox.test.ts`의 `CHAT-R10` 테스트를 `CHAT-R10: chat_muted 멤버는 chat 행 없음(activity는 CHAT-R18)`으로 고치고 activity 단언을 지운다(활동 소식 단언은 Step 1 파일이 더 강하게 확인함).
- [ ] **Step 5:** `npm run test:db` 전체 PASS.
- [ ] **Step 6:** `docs/generated/db-schema.md`·`src/lib/database.types.ts` 다시 생성.
- [ ] **Step 7:** 커밋 `feat(m9): 활동 소식 알림 따로 끄기 DB(CHAT-R18)`.
- [ ] **Step 8:** 호스팅 DB에 마이그레이션 반영 [HUMAN-GATE: account]

### Task 2: 그룹 정보·내 설정 스위치(CHAT-R10·R18)

**Depends on:** M9-T1

**Files:**
- Modify: `src/features/chat/queries.ts`, `queries.test.ts`, `use-unread-counts.ts`(같은 파일의 `useChatMuted`·`useSetChatMuted` 옆), `hooks.test.ts`, `queryKeys.ts`, `index.ts`, `strings.ts`
- Modify: `app/(modals)/group-info/[id].tsx`(채팅 알림 스위치 아래 활동 소식 알림 스위치)
- Modify: `src/features/notify-settings/{hooks.ts,hooks.test.ts,NotifySettings.tsx,NotifySettings.test.tsx,strings.ts}`(M8-T2가 만듦. 스위치 4번째)
- Modify: `docs/design-docs/redesign-copy.md`(C-109 줄에 바뀐 문구와 "2026-12-03 #224" 적기)

**Interfaces:**
- Consumes: Task 1의 `set_activity_muted`, `group_members.activity_muted`, `set_notify_settings` 4인자.
- Produces: `setActivityMuted(client, groupId: string, muted: boolean): Promise<void>`, `fetchActivityMuted(client, groupId: string, userId: string): Promise<boolean>`, `useActivityMuted(groupId: string, userId: string | null)`, `useSetActivityMuted(groupId: string)`, `chatKeys.activityMuted(groupId)`. `useNotifySettings()` 반환에 `activity: boolean`.
- 문구(사람 확인 필요, PR `## 사람 확인 필요`에 적음):
  - `muteTitle: '채팅 알림'`, `muteHint: '끄면 이 그룹의 채팅 알림이 오지 않아요.'`
  - `activityMuteTitle: '활동 소식 알림'`, `activityMuteHint: '끄면 이 그룹에서 누가 기록을 남겼다는 알림이 오지 않아요.'`
  - 두 스위치 아래 한 줄: `muteFootnote: '챌린지 알림과 쪽지 알림은 계속 와요.'`
  - 실패 안내: `activityMuteFailed: '활동 소식 알림을 바꾸지 못했어요. 잠시 뒤에 다시 해 주세요.'`
  - 내 설정: 레이블 `'활동 소식 알림'`, 설명 `'모든 그룹에서 누가 기록을 남겼다는 알림'`

- [ ] **Step 1: 실패 테스트**
  - `queries.test.ts`: `CHAT-R18: 활동 소식 알림 끄기는 set_activity_muted, 상태는 내 멤버 행 activity_muted에서 읽는다`(호출 문자열 `rpc(set_activity_muted,{"p_group_id":"g1","p_muted":true})`)
  - `hooks.test.ts`: `CHAT-R18: useSetActivityMuted 성공하면 activityMuted 키를 무효화`, `실패하면 원래 값으로 돌아가고 activityMuteFailed 안내`
  - `NotifySettings.test.tsx`: `SOC-R15: 스위치 4개, "활동 소식 알림" 접근성 레이블·role switch, 누르면 set({ activity: false })`
  - 그룹 정보 화면(`app/`)은 테스트 예외다. 두 스위치의 `accessibilityLabel`은 각각 `chatStrings.muteTitle`, `chatStrings.activityMuteTitle`로 둔다.
- [ ] **Step 2:** `npm test -- chat notify-settings` → FAIL.
- [ ] **Step 3:** 쿼리·훅·문구 구현, 그룹 정보 화면에 스위치 추가(기존 채팅 알림 스위치와 같은 `ListRow`·`Switch` 패턴, `value={!(activityMuted.data ?? false)}`, 불러오는 중·저장 중 비활성), 내 설정에 4번째 스위치. "알림 꺼짐" 표시 조건은 바꾸지 않는다.
- [ ] **Step 4:** `npm test -- chat notify-settings` PASS, `npm run verify` 전체 PASS.
- [ ] **Step 5:** Android 에뮬레이터에서 그룹 정보·내 설정 화면 캡처(기본·큰 글씨). 큰 글씨에서 두 스위치 설명이 잘리지 않는지 본다.
- [ ] **Step 6:** 커밋 `feat(m9): 활동 소식 알림 스위치(CHAT-R18)`.
- [ ] **Step 7:** 실기기 두 대: A가 그룹 X의 채팅 알림만 끄고 B가 메시지·기록을 올리면 A에게 활동 소식만 온다. A가 활동 소식 알림도 끄면 아무것도 안 온다. A가 내 설정에서 활동 소식만 끄면 그룹 Y의 활동 소식도 안 온다. [HUMAN-GATE: device]

## 진행
- 2026-12-03: 설계(`2026-12-03-activity-mute-design.md`) 승인 직후 계획 작성. 수락 기준(CHAT-R10·R14·R18)·용어집·ADR-0034는 설계 PR에서 고침. 코드 작업 없음.

## 알게 된 것
- 2026-12-03 #230 머지 뒤 main을 반영: SOC-R15의 "#224가 정한다" 줄을 이 설계 PR에서 바로 "활동 소식 알림" 종류로 고쳤다(계획 Task에서 뺌).
- #225(PR #230, M8)가 내 설정 알림 칸을 `profiles.notify_*`와 `push_allowed(u, kind)`로 만들고 `'activity'`는 true로 비워 두었다. 이 계획은 그 자리를 채운다. M8-T2 이름이 머지 때 바뀌면 plan-cascade로 고친다.
- 단계 이름 M9와 마이그레이션 대역 `00090x`는 #223(M7 예상)·#225(M8)와 겹치지 않게 고른 것이다. 머지 순서가 달라지면 조정자가 바꾼다.

## 결정 기록
- 2026-12-03 (사람) 방마다 두 스위치 + 내 설정 하나(방법 A), 둘 다 켜져야 보냄, 이름 "활동 소식 알림". #224, ADR-0034
- 2026-12-03 (설계 세션 판단, 승인 때 알림) "알림 꺼짐" 표시는 채팅 알림만 봄, `chat_muted = true`는 `activity_muted = true`로 옮김, M6·M8-T2 뒤에 구현.

## 막힌 것 / 물을 것
- 없음. (Task 2 문구는 PR에서 사람 확인)
