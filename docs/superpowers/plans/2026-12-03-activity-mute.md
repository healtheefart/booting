# 활동 소식 알림 따로 끄기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**단계:** M9
**상태:** 진행 전
**Depends on:** M6, M8-T2
**앞 계획 반영:** #221(2026-12-08), #226(2026-12-08), #227(2026-12-08), #228(2026-12-08), #229(2026-12-08), #230(2026-12-08), #232(2026-12-08), #233(2026-12-08), #236(2026-12-08), #240(2026-12-08), #242(2026-12-08), #243(2026-12-08), #244(2026-12-08), #251(2026-12-08), #259(2026-12-08), #264(2026-12-08), #266(2026-12-08), #265(2026-12-08), #263(2026-12-08), #268(2026-12-08), #260(2026-12-08), #270(2026-12-08), #272(2026-12-08), #273(2026-12-08), #274(2026-12-08), #275(2026-12-08), #276(2026-12-08), #280(2026-12-08), #281(2026-12-08), #271(2026-12-08), #282(2026-12-08), #287(2026-12-08), #289(2026-12-08), #292(2026-12-08), #290(2026-12-09), #297(2026-12-09), #302(2026-12-09), #303(2026-12-09), #304(2026-12-09), #305(2026-12-09)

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
- 트리거·함수를 고칠 때는 최신 정의를 복사해서 고친다(`grep -ln "<함수 이름>" supabase/migrations` 중 가장 뒤 파일). 2026-12-08 코드 기준: `messages_after_insert_push` → `20261123000803_direct_rooms.sql:412`(1대1 방 제목 `coalesce(v_group_name, v_nick)`, 채팅 분기 `push_allowed(m.user_id, 'chat')`, 차단 거르기 유지), `push_allowed`·`set_notify_settings` → `20261123000802_notify_settings.sql`, `set_chat_muted` → `20261123000102_chat_write.sql:68`. `000804`(챌린지 알림)는 `push_allowed`를 부르기만 하고 다시 만들지 않는다.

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
- Consumes(머지된 M8-T2 #281 코드로 확인, `20261123000802_notify_settings.sql`): `profiles.notify_chat|notify_challenge|notify_note`(boolean not null default true), `public.push_allowed(p_user uuid, p_kind text) returns boolean`(language sql stable security definer, public·anon·authenticated 실행 회수, 프로필 행이 없으면 true, 지금 `'activity'`는 `else true`), `public.set_notify_settings(p_chat boolean, p_challenge boolean, p_note boolean) returns void`(null 인자는 "그대로 둠", 로그인 안 했으면 `P0001 not_authenticated`). `public.set_chat_muted(p_group_id uuid, p_muted boolean) returns void`(`20261123000102_chat_write.sql:68`).
- 3인자로 부르는 곳(2026-12-08 코드): `supabase/tests/challenge-alarms.test.ts:434,657`(`set_notify_settings(null, false, null)`), `supabase/tests/notify-settings.test.ts:34`(`setSettings` 도우미), 앱 `src/features/notify-settings/hooks.ts:38`(`p_chat`·`p_challenge`·`p_note` 이름 인자). 4번째 인자에 `default null`을 주어 이 호출이 그대로 동작하게 한다(호스팅 DB에 Task 1이 먼저 반영되고 앱이 Task 2 전이어도 설정 저장이 깨지지 않음).
- Produces:
  - `group_members.activity_muted boolean not null default false`
  - `public.set_activity_muted(p_group_id uuid, p_muted boolean) returns void` — 본인(`auth.uid()`)의 현재 멤버 행만 바꾼다. 로그인 안 했으면 `P0001 not_authenticated`.
  - `profiles.notify_activity boolean not null default true`, `push_allowed(u, 'activity')` → `notify_activity`
  - `public.set_notify_settings(p_chat boolean, p_challenge boolean, p_note boolean, p_activity boolean default null) returns void`(인자 수가 바뀌므로 3인자 판은 `drop function public.set_notify_settings(boolean, boolean, boolean)` 후 4인자로 다시 만든다. revoke·grant도 4인자 시그니처로. 앱 호출부는 Task 2에서 `p_activity`를 더함)

- [x] **Step 1: 실패 테스트** `supabase/tests/activity-mute.test.ts`(기존 `push-outbox.test.ts`의 그룹·기록 만들기 도우미를 따라 씀):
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
  - `SOC-R15: set_notify_settings를 세 인자로 불러도 notify_activity는 그대로다`(4번째 인자 기본값 null)
  - `CHAT-R18: 1대1 방에서도 activity_muted 멤버에게는 activity 행이 없다`(`000803` 1대1 방 제목 분기를 다시 만들 때 빠지지 않는지)
- [x] **Step 2:** `npm run test:db -- activity-mute` → FAIL(칼럼·함수 없음).
- [x] **Step 3:** `20261123000901_activity_mute.sql` 작성: 칼럼 두 개, 옮기기 update, `set_activity_muted`(`set_chat_muted` 본문을 따라 씀), `push_allowed`에 `'activity'` 분기, `set_notify_settings` 4인자(`p_activity boolean default null`, `notify_activity = coalesce(p_activity, notify_activity)`), `messages_after_insert_push`(바탕은 `20261123000803_direct_rooms.sql:412` 정의. 제목 `coalesce(v_group_name, v_nick)`·채팅 분기·차단 거르기·revoke는 그대로)의 activity 분기 조건을 `and not m.activity_muted and public.push_allowed(m.user_id, 'activity')`로(그 분기의 `not m.chat_muted`는 뺌). `group_members` update 권한은 RPC로만(02-groups 정책 그대로, 칼럼 update grant를 새로 주지 않음).
- [x] **Step 4:** `push-outbox.test.ts`의 `CHAT-R10` 테스트를 `CHAT-R10: chat_muted 멤버는 chat 행 없음(activity는 CHAT-R18)`으로 고치고 activity 단언을 지운다(활동 소식 단언은 Step 1 파일이 더 강하게 확인함).
- [x] **Step 5:** `npm run test:db` 전체 PASS.
- [x] **Step 6:** `docs/generated/db-schema.md`는 `npm run gen:db-schema`로 다시 만든다. `src/lib/database.types.ts`는 supabase CLI·Docker가 없으면 손으로 고친다(#281·#282와 같음: `group_members.activity_muted`, `profiles.notify_activity`, `set_activity_muted`, `set_notify_settings` Args에 `p_activity?: boolean`).
- [x] **Step 7:** 커밋 `feat(m9): 활동 소식 알림 따로 끄기 DB(CHAT-R18)`.
- [ ] **Step 8:** 호스팅 DB에 마이그레이션 반영 [HUMAN-GATE: account]

### Task 2: 그룹 정보·내 설정 스위치(CHAT-R10·R18)

**Depends on:** M9-T1

**Files:**
- Modify: `src/features/chat/queries.ts`, `src/features/chat/queries.test.ts`, `src/features/chat/use-unread-counts.ts`(같은 파일의 `useChatMuted`·`useSetChatMuted` 옆), `src/features/chat/hooks.test.ts`, `src/features/chat/queryKeys.ts`, `src/features/chat/index.ts`, `src/features/chat/index.test.ts`(공개 이름 목록에 새 훅 둘), `src/features/chat/strings.ts`
- Modify: `app/(modals)/group-info/[id].tsx`(채팅 알림 스위치 아래 활동 소식 알림 스위치)
- Modify: `src/features/notify-settings/hooks.ts`, `src/features/notify-settings/hooks.test.ts`, `src/features/notify-settings/use-notify-settings.test.ts`(RPC 인자 단언에 `p_activity: null`), `src/features/notify-settings/NotifySettings.tsx`, `src/features/notify-settings/NotifySettings.test.tsx`, `src/features/notify-settings/strings.ts`(M8-T2 #281이 만듦. 스위치 4번째)
- Modify: `docs/design-docs/redesign-copy.md`(C-109 줄에 바뀐 문구와 "2026-12-03 #224" 적기. 그 줄의 위치 칸은 `groups/strings.ts`로 적혀 있으나 실제 문구는 `src/features/chat/strings.ts`의 `muteTitle`·`muteHint`·`muteFailed`)

**Interfaces:**
- Consumes: Task 1의 `set_activity_muted`, `group_members.activity_muted`, `set_notify_settings` 4인자.
- Produces: `setActivityMuted(client, groupId: string, muted: boolean): Promise<void>`, `fetchActivityMuted(client, groupId: string, userId: string): Promise<boolean>`, `useActivityMuted(groupId: string, userId: string | null)`, `useSetActivityMuted(groupId: string)`, `chatKeys.activityMuted(groupId)`. `useSetActivityMuted`는 `useSetChatMuted`처럼 성공하면 `qc.setQueryData(chatKeys.activityMuted(groupId), muted)`로 캐시를 그 값으로 바꾼다(낙관적 반영 없음, 실패하면 캐시 그대로). `useNotifySettings()` 반환에 `activity: boolean`(`NotifyValues`·`NOTIFY_DEFAULTS`·`rowSchema`·`fetchNotifySettings` select에 `notify_activity`, `saveNotifySettings`에 `p_activity`).
- 문구(사람 확인 필요, PR `## 사람 확인 필요`에 적음):
  - `muteTitle: '채팅 알림'`, `muteHint: '끄면 이 그룹의 채팅 알림이 오지 않아요.'`
  - `activityMuteTitle: '활동 소식 알림'`, `activityMuteHint: '끄면 이 그룹에서 누가 기록을 남겼다는 알림이 오지 않아요.'`
  - 두 스위치 아래 한 줄: `muteFootnote: '챌린지 알림과 쪽지 알림은 계속 와요.'`
  - 실패 안내: `activityMuteFailed: '활동 소식 알림을 바꾸지 못했어요. 잠시 뒤에 다시 해 주세요.'`
  - 내 설정: 레이블 `'활동 소식 알림'`, 설명 `'모든 그룹에서 누가 기록을 남겼다는 알림'`

- [ ] **Step 1: 실패 테스트**
  - `queries.test.ts`: `CHAT-R18: 활동 소식 알림 끄기는 set_activity_muted, 상태는 내 멤버 행 activity_muted에서 읽는다`(호출 문자열 `rpc(set_activity_muted,{"p_group_id":"g1","p_muted":true})`)
  - `hooks.test.ts`: `CHAT-R18: useSetActivityMuted 성공하면 activityMuted 캐시를 그 값으로 바꾼다`, `CHAT-R18: useSetActivityMuted 실패하면 activityMuted 캐시가 원래 값 그대로이고 isError`(실패 안내 `activityMuteFailed`는 그룹 정보 화면이 `isError`일 때 띄운다. 기존 `muteFailed` 인라인 안내와 같은 방식)
  - `NotifySettings.test.tsx`: `SOC-R15: 스위치 4개, "활동 소식 알림" 접근성 레이블·role switch, 누르면 set({ activity: false })`(기존 `SOC-R15: 스위치 3개(채팅·챌린지·쪽지 알림)를 보인다`를 이 테스트로 바꿈)
  - `notify-settings/hooks.test.ts`·`use-notify-settings.test.ts`: 기존 RPC 인자 단언에 `p_activity: null`을 더하고, `SOC-R15: activity만 바꾸면 p_activity만 보내고 나머지는 null`을 더함
  - 그룹 정보 화면(`app/`)은 테스트 예외다. 두 스위치의 `accessibilityLabel`은 각각 `chatStrings.muteTitle`, `chatStrings.activityMuteTitle`로 둔다.
- [ ] **Step 2:** `npm test -- chat notify-settings` → FAIL.
- [ ] **Step 3:** 쿼리·훅·문구 구현, 그룹 정보 화면에 스위치 추가(기존 채팅 알림 스위치와 같은 `<Section>` 안, 같은 `SwitchRow` 패턴(`label`·`hint`·`accessibilityLabel`·`style={styles.switchRow}`), `value={!(activityMuted.data ?? false)}`, 불러오는 중·저장 중 비활성), 내 설정에 4번째 스위치. "알림 꺼짐" 표시 조건은 바꾸지 않는다.
- [ ] **Step 4:** `npm test -- chat notify-settings` PASS, `npm run verify` 전체 PASS.
- [ ] **Step 5:** Android 에뮬레이터에서 그룹 정보·내 설정 화면 캡처(기본·큰 글씨). 큰 글씨에서 두 스위치 설명이 잘리지 않는지 본다.
- [ ] **Step 6:** 커밋 `feat(m9): 활동 소식 알림 스위치(CHAT-R18)`.
- [ ] **Step 7:** 실기기 두 대: A가 그룹 X의 채팅 알림만 끄고 B가 메시지·기록을 올리면 A에게 활동 소식만 온다. A가 활동 소식 알림도 끄면 아무것도 안 온다. A가 내 설정에서 활동 소식만 끄면 그룹 Y의 활동 소식도 안 온다. [HUMAN-GATE: device]

### Task 3: 큰 글씨에서 채팅 화면 배치(#247)

**Files:**
- Modify: `src/features/chat/Composer.tsx`, `src/features/chat/Composer.test.tsx`, `src/features/chat/NotificationsOffBanner.tsx`, `src/features/chat/NotificationsOffBanner.test.tsx`
- Modify: `app/group/[id]/index.tsx`(배너·`SegmentTabs` 배치)
- 함께 확인(고치지 않음): `app/direct/[userId].tsx`(빈 1대1 방, 같은 `Composer`를 씀), `src/features/direct/room-views.tsx`(`RoomHeaderTitle`, 머리 제목·"알림 꺼짐" 표시)

범위: 배치(높이·줄 수·글씨 배율 상한)만 고친다. 입력 안내 문구(`chatStrings.inputPlaceholder`)를 줄이거나 배너를 접게 하는 것은 문구·동작 결정이라 이 Task에 넣지 않는다(막힌 것 참고). `src/features/chat/strings.ts`는 고치지 않는다(Task 2와 파일이 겹치지 않게).

- [x] **Step 1: 실패 테스트**
  - `Composer.test.tsx`: `#247: 입력창 최소 높이가 보내기 버튼 높이와 같다`, `#247: 입력 전 입력창은 큰 글씨에서도 안내 글 때문에 여러 줄 높이로 커지지 않는다`(`onPickPhoto`·`onNote`를 모두 넘겨 [사진]·[쪽지]·[보내기] 세 버튼이 있는 상태로 렌더)
  - `NotificationsOffBanner.test.tsx`: `#247: 알림 꺼짐 배너 글씨는 maxFontSizeMultiplier(useMaxFontScale)로 배율 상한을 둔다`
- [x] **Step 2:** `npm test -- chat` → FAIL.
- [x] **Step 3:** 구현. `Composer`의 `styles.input.minHeight`를 버튼 높이에 맞추고, 비어 있을 때 안내 글이 입력창 높이를 늘리지 않게 한다. 배너·구간 버튼 글씨에 `useMaxFontScale()` 상한을 둔다(`app/group/[id]/index.tsx`의 `SegmentTabs`는 테스트 예외). 입력 줄은 #290·#303 뒤 [사진]·[쪽지]·입력창·[보내기]이고 양옆 버튼은 글자만 둔다. 큰 글씨에서 버튼 폭이 늘어 입력창이 좁아지므로 이 상태를 기준으로 고친다. 머리는 `RoomHeaderTitle`(#290)·배너·`SegmentTabs` 순서다.
- [x] **Step 4:** `npm test -- chat` PASS, `npm run verify` 전체 PASS.
- [ ] **Step 5:** [HUMAN-GATE: device] Android 에뮬레이터 font_scale 1.0·2.0에서 그룹 화면 채팅 구간 캡처(M6-T13 캡처 23과 비교). 2.0에서 메시지가 두 개 이상 보이는지 본다. 1대1 방(머리 아바타, 구간 버튼 포함)과 [쪽지] 버튼이 있는 입력 줄도 같이 찍는다.
- [x] **Step 6:** 커밋 `fix(m9): 큰 글씨에서 채팅 화면 배치(#247)`. PR `## 이슈`에 `Closes #247`(문구·배너 결정이 남으면 `Refs #247`).

## 보안 검토

| 위험 | 공격 시나리오 | 대응 | 위치 | 검증 테스트 |
|---|---|---|---|---|
| 남의 활동 소식 알림을 몰래 끄기 | 같은 그룹 멤버가 group_members를 직접 update해 상대의 activity_muted를 켬 | 기존: 칼럼 update 권한 없음, 쓰기는 `set_activity_muted` RPC로만 하고 `user_id = auth.uid()` 행만 바꿈 | Task 1 Step 3, `supabase/migrations/20261123000901_activity_mute.sql` | `CHAT-R18: set_activity_muted는 본인 행만 바꾼다` |
| 멤버가 아닌 그룹에 RPC 호출 | 남의 그룹 id로 불러 그 그룹 행을 바꾸거나 응답 차이로 그룹 존재를 알아냄 | 기존: 본인·현재 멤버 행만 바꾸고 없으면 `not_member`(`set_chat_muted`와 같은 응답) | Task 1 Step 3 | `CHAT-R18: 멤버가 아닌 그룹 id로 set_activity_muted를 불러도 아무 행도 바뀌지 않는다` |
| security definer 함수 실행 범위 | anon이 RPC를 부르거나 authenticated가 `push_allowed`로 남의 설정을 알아냄 | 기존: `search_path = ''`, `auth.uid()` 확인, public·anon 회수 후 authenticated만 허용, `push_allowed`는 authenticated도 회수 | Task 1 Step 3 | `CHAT-R18: anon은 set_activity_muted를 실행할 수 없다` |
| 3인자 함수를 지우고 다시 만들 때 권한 누락 | 새 4인자 함수가 기본값(PUBLIC 실행)으로 열림 | 기존: 4인자 시그니처로 revoke·grant를 다시 함 | Task 1 Step 3 | `SOC-R15: set_notify_settings 4인자로 notify_activity를 바꾼다` |
| 앱 전체 활동 소식 설정 노출 | 같은 그룹 멤버가 `profiles.notify_activity`를 읽음 | 기존: `profiles_select`가 본인 행만 허용, `public_profiles` 뷰 그대로 | Task 1 Step 3, `supabase/migrations/20261123000802_notify_settings.sql` | `SOC-R15: 다른 사람의 알림 설정은 읽을 수 없다` |
| 트리거를 다시 만들 때 거르기 조건이 빠짐 | 차단한 사람의 기록 소식이 오거나 나간 멤버·기록한 본인에게 푸시가 감 | 기존: 최신 정의(`000803`)를 이어받고 activity 분기 조건만 바꿈(차단·현재 멤버·본인 제외 그대로) | Task 1 Step 3 | `CHAT-R18: 활동 소식은 기록한 본인·나간 멤버·기록한 사람을 차단한 멤버에게 가지 않는다`, `CHAT-R18: 1대1 방에서도 activity_muted 멤버에게는 activity 행이 없다` |
| 옮기기 누락으로 원치 않던 푸시가 늘어남 | 이미 채팅 알림을 꺼 둔 사람에게 마이그레이션 뒤 활동 소식이 감 | 기존: 옮기기 update로 끈 상태를 이어받음 | Task 1 Step 3 | `CHAT-R18: 옮기기 - 마이그레이션 전 chat_muted true였던 행은 activity_muted true` |
| (M9-T3) 배치를 고치다 보내기·권한 경로가 바뀜 | 없음: Task 3은 입력창 높이와 글씨 배율 상한만 바꾸고 메시지 검증·권한은 DB가 그대로 판정 | 기존: 범위를 배치로 한정(`strings.ts`·보내기 로직·"알림 꺼짐" 표시 조건은 고치지 않음) | Task 3, `src/features/chat/Composer.tsx`, `src/features/chat/NotificationsOffBanner.tsx` | `#247: 입력창 최소 높이가 보내기 버튼 높이와 같다` |

### 사람이 결정할 것
- M9-방별 알림 끔 상태 노출(같은 방 멤버가 `group_members.chat_muted`·`activity_muted`를 조회로 알 수 있음): 2026-12-08 B로 결정, #288에서 처리. Task 1은 지금 구현 그대로 진행한다.

### 제안하지 않은 것
- 나간 그룹에서 `set_activity_muted` 호출 테스트 — `left_at is null` 조건으로 이미 거절되고 나간 멤버는 푸시 대상이 아니다.
- `set_activity_muted` 호출 횟수 제한 — 본인 행 불리언 하나만 바꾸고 푸시를 만들지 않는다.
- `p_muted` null을 false로 처리 — `set_chat_muted`와 같고 알림이 켜지는 쪽으로만 기운다.
- 푸시 본문 정보 점검 — 이 Task는 제목·본문 모양을 바꾸지 않는다.
- 다음 Task로 넘길 것(M9-T2 `useSetActivityMuted` 실패 시 캐시 유지·isError)은 Task 2 Step 1 테스트에 이미 있다.
- (M9-T3) 입력창 높이 상한 때문에 긴 글이 가려지는 문제 — 보안이 아니라 사용성 문제이고 글 길이는 DB가 정한다.
- (M9-T3) 배너·입력 줄의 로그·Sentry 정보 노출 점검 — 두 파일에 로그 호출이 없고 Task 3도 더하지 않는다.

## 보안 확인

| 위험 | 대응 전(이 대응이 없으면 생기는 일) | 대응 후 | 구현 | 테스트 | 판정 |
|---|---|---|---|---|---|
| 남의 활동 소식 알림을 몰래 끄기 | 같은 그룹 멤버가 직접 update로 상대의 활동 소식 알림을 끔 | 칼럼 update 권한 없음, RPC가 본인 행만 바꿈 | `supabase/migrations/20261123000901_activity_mute.sql:24` | `CHAT-R18: set_activity_muted는 본인 행만 바꾼다` | 구현됨 |
| 멤버가 아닌 그룹에 RPC 호출 | 남의 그룹 행을 바꾸거나 응답 차이로 그룹 존재를 알아냄 | 본인·현재 멤버 행만, 없으면 `not_member` | `supabase/migrations/20261123000901_activity_mute.sql:36` | `CHAT-R18: 멤버가 아닌 그룹 id로 set_activity_muted를 불러도 아무 행도 바뀌지 않는다` | 구현됨 |
| security definer 함수 실행 범위 | anon이 RPC를 부르거나 남의 알림 설정을 알아냄 | `search_path = ''`, `auth.uid()` 확인, anon 회수, `push_allowed`는 authenticated도 회수 | `supabase/migrations/20261123000901_activity_mute.sql:44` | `CHAT-R18: anon은 set_activity_muted를 실행할 수 없다` | 구현됨 |
| 3인자 함수를 지우고 다시 만들 때 권한 누락 | 새 4인자 함수를 누구나 실행 | 4인자 시그니처로 revoke·grant 다시 함 | `supabase/migrations/20261123000901_activity_mute.sql:105` | `SOC-R15: set_notify_settings 4인자로 notify_activity를 바꾼다` | 구현됨 |
| 앱 전체 활동 소식 설정 노출 | 같은 그룹 멤버가 내 앱 전체 활동 소식 설정을 읽음 | `profiles_select` 본인 행만, `public_profiles` 뷰 그대로 | `supabase/migrations/20261123000901_activity_mute.sql:10` | `SOC-R15: 다른 사람의 알림 설정은 읽을 수 없다` | 구현됨 |
| 옮기기 누락으로 원치 않던 푸시가 늘어남 | 채팅 알림을 꺼 둔 사람에게 활동 소식이 쏟아짐 | `chat_muted` 행을 `activity_muted = true`로 옮김 | `supabase/migrations/20261123000901_activity_mute.sql:19` | `CHAT-R18: 옮기기 - 마이그레이션 전 chat_muted true였던 행은 activity_muted true` | 구현됨 |
| 트리거를 다시 만들 때 거르기 조건이 빠짐 | 차단한 사람의 기록 소식이 오거나 나간 멤버·기록한 본인에게 푸시가 감 | 현재 멤버·본인 제외·차단 거르기 유지, activity 분기만 바꿈 | `supabase/migrations/20261123000901_activity_mute.sql:158` | `CHAT-R18: 활동 소식은 기록한 본인·나간 멤버·기록한 사람을 차단한 멤버에게 가지 않는다` | 구현됨 |
| (M9-T3) 배치를 고치다 보내기·권한 경로가 바뀜 | 큰 글씨 배치를 고치다 메시지 검증·보내기 조건·"알림 꺼짐" 표시 조건이 함께 바뀜 | 입력창 높이 스타일만 바꾸고 `messageBodySchema`·보내기 조건·`strings.ts`·`NotificationsOffBanner.tsx`는 그대로(메시지 검증은 DB가 다시 함) | `src/features/chat/Composer.tsx:75` | `#247: 입력창 최소 높이가 보내기 버튼 높이와 같다` | 구현됨 |

## HUMAN-GATE 상태

| ID | 단계 | 상태 | blocks | 산출물 | 이슈 |
|---|---|---|---|---|---|
| M9-T1-S8 | M9 | 남음 |  | 활동 소식 마이그레이션(`20261123000901_activity_mute.sql`) 호스팅 DB 반영. #257(701~704)·801~804와 묶어 한 번에 db push | #300 |
| M9-T2-S7 | M9 | 남음 |  | 실기기 두 대로 방별·앱 전체 활동 소식 알림 끄기 확인(Task 2 Step 7) | #301 |
| M9-T3-S5 | M9 | 남음 |  | 큰 글씨(font_scale 1.0·2.0) 그룹·1대1 방 채팅 화면 캡처, 2.0에서 메시지 두 개 이상 보이는지 확인(Task 3 Step 5) | #308 |

## 진행
- 2026-12-03: 설계(`2026-12-03-activity-mute-design.md`) 승인 직후 계획 작성. 수락 기준(CHAT-R10·R14·R18)·용어집·ADR-0034는 설계 PR에서 고침. 코드 작업 없음.
- 2026-12-08: plan-cascade in 모드로 머지 PR 34건(#221~#292)과 fix-in:M9 이슈 #247 반영. Task 1·2 이름·Files를 코드 기준으로 고치고 Task 3(#247)을 더함.
- 2026-12-09: plan-cascade in 모드로 머지 PR 6건(#290, #297, #302, #303, #304, #305) 반영. Task 3 Files·Step 1·3·5를 바뀐 채팅 화면(1대1 방 머리, [쪽지] 버튼)에 맞춤. 새 fix-in:M9 이슈 없음, 닫힌 게이트 없음(#300·#301 열림).
- 2026-12-08: Task 1 완료(Step 1~7). `20261123000901_activity_mute.sql`, `activity-mute.test.ts` 13개, CHAT-R10 테스트 이름·단언 고침. DB 테스트 519개 통과. Step 8(호스팅 DB 반영)은 사람 게이트.
- 2026-12-09: Task 3 Step 1~4·6 완료. `Composer` 입력창 최소 높이를 버튼 높이(56)로, 비어 있을 때 높이 상한을 한 줄(OS 배율 2.0에서 69)로 둠. 배너·`SegmentTabs` 글씨는 이미 `AppText`가 2.0배 상한을 붙여 코드 변경 없음(배너 회귀 테스트만 더함). Step 5(에뮬레이터 캡처)는 사람 게이트로 넘김(M9-T3-S5).

## 알게 된 것
- 2026-12-03 #230 머지 뒤 main을 반영: SOC-R15의 "#224가 정한다" 줄을 이 설계 PR에서 바로 "활동 소식 알림" 종류로 고쳤다(계획 Task에서 뺌).
- #225(PR #230, M8)가 내 설정 알림 칸을 `profiles.notify_*`와 `push_allowed(u, kind)`로 만들고 `'activity'`는 true로 비워 두었다. 이 계획은 그 자리를 채운다. M8-T2 이름이 머지 때 바뀌면 plan-cascade로 고친다.
- 단계 이름 M9와 마이그레이션 대역 `00090x`는 #223(M7 예상)·#225(M8)와 겹치지 않게 고른 것이다. 머지 순서가 달라지면 조정자가 바꾼다.
- 2026-12-08 M9-T2: `set_notify_settings`는 4인자 `(p_chat, p_challenge, p_note, p_activity default null)`이다. 타입은 `p_activity?: boolean`이라 기존 3인자 호출도 타입·DB 모두 통과한다. Task 2에서 앱 호출부에 `p_activity`를 넣는다.
- 2026-12-08 M9-T2: `set_activity_muted(p_group_id, p_muted)`는 `set_chat_muted`와 같이 멤버가 아니면 `P0001 not_member`, 로그인 안 했으면 `P0001 not_authenticated`를 던진다. `group_members.activity_muted`는 직접 update가 막혀 있다(권한 오류 또는 0행).
- 2026-12-08 M9-T1: 옮기기 테스트는 `createTestDb({ stopBefore: '20261123000901' })`와 `applyRemainingMigrations()`로 마이그레이션 직전 DB를 만들어 확인한다. 이 마이그레이션 뒤에 같은 함수(`push_allowed`, `messages_after_insert_push`, `set_notify_settings`)를 다시 만드는 마이그레이션은 `activity_muted`·`notify_activity` 조건을 이어받아야 한다.
- 2026-12-08 M9-T1: `database.types.ts`는 supabase CLI 없이 손으로 고쳤다(`group_members.activity_muted`, `profiles.notify_activity`, `set_activity_muted`, `set_notify_settings.p_activity?`). 호스팅 반영 뒤 다시 생성하면 같은 결과여야 한다.
- 2026-12-09 M9-T3: `AppText`는 호출자 값과 상관없이 `maxFontSizeMultiplier`를 2.0/앱 배율로 덮어쓴다. 그래서 배너·구간 버튼 글씨에 상한을 "더 두는" 코드는 효과가 없고, 큰 글씨에서 이 둘의 높이를 줄이려면 상한을 2.0보다 낮추거나(SOC-R8 결정) 문구·접기(막힌 것)가 필요하다.
- 2026-12-09 M9-T3: 입력창에 `lineHeight`를 주면 iOS 여러 줄 입력창에서 글자·커서가 어긋나므로 주지 않는다. 비었을 때 높이 상한은 `INPUT_LINE_RATIO`(1.3) 기준이라 Android 14 이상 비선형 글꼴 배율에서는 안내 글 둘째 줄 윗부분이 조금 보일 수 있다(실기기 확인 몫).

## 결정 기록
- 2026-12-03 (사람) 방마다 두 스위치 + 내 설정 하나(방법 A), 둘 다 켜져야 보냄, 이름 "활동 소식 알림". #224, ADR-0034
- 2026-12-03 (설계 세션 판단, 승인 때 알림) "알림 꺼짐" 표시는 채팅 알림만 봄, `chat_muted = true`는 `activity_muted = true`로 옮김, M6·M8-T2 뒤에 구현.
- 2026-12-08 plan-cascade(#281): Task 1 Consumes의 M8-T2 이름·시그니처를 확인(바뀐 이름 없음, `push_allowed`·`set_notify_settings`·`profiles.notify_*` 그대로)하고 "이름이 다르면" 가정 문구를 지움. `set_notify_settings` 4번째 인자를 `p_activity boolean default null`로 바꿔 3인자 호출(`challenge-alarms.test.ts:434,657`, `notify-settings.test.ts:34`, 앱 `notify-settings/hooks.ts:38`)이 Task 2 전에도 깨지지 않게 함, 테스트 `SOC-R15: set_notify_settings를 세 인자로 불러도 notify_activity는 그대로다` 더함. `database.types.ts`는 손으로 고칠 수 있음을 Step 6에 적음. 근거: `supabase/migrations/20261123000802_notify_settings.sql`, PR #281 `## 계획 대비 달라진 점`, M8 계획 알게 된 것 2026-12-05 #224 줄
- 2026-12-08 plan-cascade(#282): `messages_after_insert_push` 바탕 정의를 `000416`에서 `20261123000803_direct_rooms.sql:412`(1대1 방 제목 `coalesce(그룹 이름, 닉네임)`)로 바꾸고, 1대1 방 activity_muted 테스트를 더함. 근거: PR #282 `## 계획 대비 달라진 점`, `supabase/migrations/20261123000803_direct_rooms.sql:408-468`
- 2026-12-08 plan-cascade(#289): `000804`가 `push_allowed`를 부르기만 하고 트리거는 activity만 푸시함을 확인(`alarm_changed`는 푸시 없음). Task 변경 없음, Global Constraints 최신 정의 위치만 적음. 근거: `supabase/migrations/20261123000804_challenge_alarms.sql:117,198`
- 2026-12-08 plan-cascade(#243, #244, #226): 그룹 정보 화면 채팅 알림 스위치가 `SwitchRow`(`ListRow`·`Switch` 아님)이고 실패 안내는 `isError` 인라인, `useSetChatMuted`는 무효화가 아니라 `setQueryData`임을 반영해 Task 2 Step 1·3과 Interfaces를 고침. C-109의 실제 문구 위치(`src/features/chat/strings.ts`)를 Files에 적음. 근거: `app/(modals)/group-info/[id].tsx:319-332`, `src/features/chat/use-unread-counts.ts:40-55`
- 2026-12-08 plan-cascade(#281): Task 2 Files에 `src/features/notify-settings/use-notify-settings.test.ts`(RPC 인자 단언)와 `src/features/chat/index.test.ts`(공개 이름 목록)를 더하고 경로를 전체 경로로 씀. 근거: `use-notify-settings.test.ts:69`, `src/features/chat/index.test.ts:31-32`
- 2026-12-08 plan-cascade(#221, #227, #228, #229, #230, #232, #233, #236, #240, #242, #251, #259, #260, #263, #264, #265, #266, #268, #270, #271, #272, #273, #274, #275, #276, #280, #287, #292): 반영할 변화 없음. M9 Task가 쓰는 이름·파일·마이그레이션 번호(`00090x`는 비어 있음)를 건드리지 않음. #232는 이 계획을 만든 PR. 근거: 각 PR 본문, `ls supabase/migrations`(마지막 `20261123000804`)
- 2026-12-08 plan-cascade(#247): Task 3에 넣음(배치만. 문구·배너 접기는 막힌 것)
- 2026-12-08 M9-T1: `set_notify_settings` 4번째 인자 기본값 null(계획 결함 고침, plan-cascade(#281)와 같음). 3인자 판 drop 뒤 4인자로 revoke·grant를 다시 함.
- 2026-12-08 (조정자 결정) M9-방별 알림 끔 상태 노출: B(본인만 읽게)로 결정, #288에서 처리. M9-T1은 그대로 진행.
- 2026-12-09 plan-cascade(#290, #303): Task 3에 입력 줄이 [사진]·[쪽지]·입력창·[보내기]가 된 것(#303 `Composer` `onNote`)과 머리가 `RoomHeaderTitle`로 바뀐 것(#290), 빈 1대1 방 `app/direct/[userId].tsx`도 같은 `Composer`를 쓰는 것을 적고 테스트 렌더 조건·캡처 범위를 넓힘. 고칠 파일 목록은 그대로. 근거: `src/features/chat/Composer.tsx:14-66`, `app/group/[id]/index.tsx:143-146`, `app/direct/[userId].tsx:81,92`
- 2026-12-09 plan-cascade(#297): `20261123000805_notes.sql`은 `push_allowed`를 `'note'`·`'note_reply'`·`'chat'`으로 부르기만 하고 `messages_after_insert_push`를 다시 만들지 않음. `000901`의 `push_allowed`가 note 분기를 이어받았음을 확인. Task 변경 없음. 근거: `supabase/migrations/20261123000805_notes.sql:349,468,484`, `20261123000901_activity_mute.sql:50-69`
- 2026-12-09 plan-cascade(#302, #304, #305): 반영할 변화 없음. #302는 M9-T1 자체(진행 절에 기록됨). #304(1대1 방 나만 보는 방 이름, CHAT 푸시 제목 수락 기준)는 M8-T12 몫으로, 그쪽이 `messages_after_insert_push`를 다시 만들 때 `000901`의 activity 조건을 이어받아야 함(알게 된 것 2026-12-08 M9-T1 줄). #305는 챌린지 참여 상한 문서만.
- 2026-12-08 M9-T1: 구현 후 보안 확인의 누락(활동 소식 거르기 조건 테스트)에 테스트 `CHAT-R18: 활동 소식은 기록한 본인·나간 멤버·기록한 사람을 차단한 멤버에게 가지 않는다`를 더해 고침.
- 2026-12-09 M9-T3(계획 결함): Step 3의 "배너·구간 버튼 글씨에 `useMaxFontScale()` 상한을 둔다"는 이미 `AppText`가 하고 있어 `app/group/[id]/index.tsx`·`NotificationsOffBanner.tsx`는 고치지 않음. 배너 테스트는 회귀 테스트로 남김(처음부터 통과).
- 2026-12-09 (조정자 결정) M9-T3-마무리: A. 로컬 전체 verify는 메모리 부족으로 다시 돌리지 않고 CI로 확인, Step 5 캡처는 [HUMAN-GATE: device]로 넘김, 안내 문구·알림 꺼짐 안내 접기는 후속 #307(문구·동작 결정 필요). PR은 Refs #247.

## 막힌 것 / 물을 것
- Task 2 문구는 PR에서 사람 확인.
- 2026-12-08 plan-cascade(#247): 큰 글씨에서 입력 안내 문구를 줄이거나 알림 꺼짐 배너를 접게 하는 것은 문구·동작 결정이라 Task 3에 넣지 않음(#307). 영향: Task 3(배치 고치기는 진행 가능)
- #288
- #300
- #301
- #307
- #308

## 반영하지 않은 제안과 이유
- #247: M9-T3(큰 글씨에서 채팅 화면 배치)에서 처리한다. 이 PR(M9-T1, DB)에서는 고치지 않고 닫지 않는다.
- #288 — 2026-12-08 결정 B(방별 알림 끔을 본인만 읽게 막기)로 정했고, 멤버 목록을 읽는 곳을 바꾸는 별도 작업이라 M9-T1에 넣지 않고 #288에서 따로 처리한다.
- #307 — 큰 글씨 채팅에서 입력 안내 문구를 짧게 하거나 알림 꺼짐 안내를 접는 것은 문구·동작을 바꾸는 결정이라 M9-T3(배치만)에 넣지 않음(조정자 결정 M9-T3-마무리).
