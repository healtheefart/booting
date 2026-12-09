# M8: 쪽지·챌린지 알림·1대1 방 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**단계:** M8
**상태:** 진행 전
**Depends on:** M6
**앞 계획 반영:** #221(2026-12-05), #226(2026-12-05), #227(2026-12-05), #228(2026-12-05), #229(2026-12-05), #232(2026-12-05), #233(2026-12-05), #236(2026-12-05), #240(2026-12-05), #242(2026-12-05), #243(2026-12-05), #244(2026-12-05), #251(2026-12-05), #259(2026-12-05), #260(2026-12-05), #263(2026-12-05), #264(2026-12-05), #265(2026-12-05), #266(2026-12-05), #268(2026-12-05), #270(2026-12-05), #272(2026-12-05), #273(2026-12-05), #274(2026-12-05), #275(2026-12-05), #276(2026-12-05), #280(2026-12-05), #281(2026-12-05), #271(2026-12-06), #282(2026-12-06), #287(2026-12-08), #289(2026-12-08), #290(2026-12-08), #292(2026-12-08), #297(2026-12-08), #303(2026-12-08), #302(2026-12-09), #304(2026-12-09), #305(2026-12-09), #309(2026-12-09), #310(2026-12-09), #311(2026-12-09), #312(2026-12-09)

**Goal:** 챙겨주기·찌르기를 걷어 내고, 챌린지 알림(요일·시각 + 다시 알림), 쪽지(글 → 3초 영상 답장), 1대1 방, 알림 종류별 설정을 만든다.

**Architecture:** DB가 모든 규칙(개수·범위·기한·제한·권한)을 판정하고(원칙 7), 예약은 pg_cron 1분 작업, 발송은 기존 `push_outbox` → `send-push`를 쓴다(원칙 10, ADR-0017). 1대1 방은 `groups.kind = 'direct'`인 두 사람 그룹이라 채팅·RLS·Storage 정책을 그대로 쓴다. 쪽지 답장 영상은 기록과 같은 기기 대기열·가로 촬영 화면·새김 모듈(M7, #223)을 쓴다.

**Tech Stack:** Supabase(Postgres, RLS, pg_cron, Storage), `test:db`(PGlite + jest), Expo(React Native, TypeScript), expo-router, expo-notifications, jest-expo.

**Spec:** `docs/superpowers/specs/2026-12-03-care-options-design.md`(승인 2026-12-03). 수락 기준 원본: `docs/specs/12-notes/requirements.md`(NOTE-R1~R13), `docs/specs/04-challenges/requirements.md`(CHL-R19~R23), `docs/specs/02-groups/requirements.md`(GRP-R18 없앰, GRP-R21~R24), `docs/specs/03-chat/requirements.md`(CHAT-R8·R10·R16·R17), `docs/specs/08-social/requirements.md`(SOC-R3·R10·R11 없앰, SOC-R6·R7·R13·R15), `docs/design-docs/decisions/ADR-0033-notes-challenge-alarms.md`.

## Global Constraints
- 시각은 KST, 하루는 새벽 4시 기준이고 `day_key`는 서버 함수(`public.day_key_of`, 기존)가 계산한다(원칙 12).
- 챌린지 알림: 챌린지마다 최대 3개, 알림 하나 = 요일 1~7개(ISO 1=월~7=일) + 시각 하나(분 단위). 다시 알림 간격은 10·20·30·60분 중 하나, 횟수는 첫 알림 뒤 1~3번, 또는 끔(둘 다 null).
- 쪽지 글: trim 뒤 1~50자. 메모: trim 뒤 1~40자(선택, REC-R18과 같음). 답장 영상 3초, 가로, 앱 카메라로만(원칙 3).
- 쪽지 답장 기한: 쪽지를 만든 뒤 24시간(`expires_at`). 기한은 찍은 시각(`captured_at`)으로 판단하되, 서버가 받는 시각은 `captured_at` + 24시간 안이어야 한다(기록 규칙과 같음).
- 쪽지 보내기 제한: 같은 보낸 사람→같은 받는 사람에 답 안 했고 기한 남은 쪽지 1개, 하루(`day_key`) 10개.
- 답장 영상 보관 1년(기록 영상과 같은 정리 작업), 만료 알림(REC-R17)에는 넣지 않는다.
- 새 표는 모두 RLS를 켠다(원칙 6). 쓰기는 RPC(`security definer`, `search_path = ''`, anon 실행 거부)로만 한다.
- 푸시 문구(정확히): 챌린지 알림 `'<제목>' 기록할 시간이에요`, 쪽지 `<보낸 사람>님의 쪽지: <글>`, 답장 `<답한 사람>님이 답장했어요`, 알림 바꿈 안내 메시지 `'<제목>' 알림이 바뀌었어요`, 답장 기한 지남 `답장 시간이 지났어요`, 새벽 안내 `새벽 4시 전 알림은 전날 기록을 알려요`. 제목은 받는 사람의 내 제목(`custom_title`)이 있으면 그것.
- 화면은 M6 디자인 시스템(ADR-0031, `MOBILE-DESIGN.md`, `components/`)만 쓰고, 셋로그 화면·그림·문구를 따라 하지 않는다(원칙 5). 접근성 레이블과 큰 글씨 모드를 지킨다(원칙 4).
- 마이그레이션 번호는 `20261123000801`부터 쓴다.

## Review Focus
1. **같은 분에 cron이 두 번 돌거나 늦게 돎** — 같은 참여자·알림·`day_key`·회차의 푸시는 한 번만 들어가야 한다. Task 5 테스트 `CHL-R20: tick을 같은 시각에 두 번 불러도 푸시는 1건`.
2. **새벽 4시 전 알림의 하루** — 월 02:00 알림은 일요일 `day_key`를 보고, 일요일에 기록했으면 보내지 않는다. Task 5 테스트 `CHL-R20: 월 02:00 알림은 전날 day_key 기록이 있으면 보내지 않는다`.
3. **오프라인으로 기한 직전에 찍은 답장이 늦게 올라감** — `captured_at`이 기한 안이면 받고, 같은 `client_id`로 두 번 와도 한 번만 저장한다. Task 7 테스트 `NOTE-R7: 기한 안에 찍고 기한 뒤에 올린 답장은 받는다`, `NOTE-R5: 같은 client_id 답장은 한 번만`.
4. **일부 쪽지 답장이 그룹 다른 멤버에게 보임** — 1대1 방 밖 사람은 쪽지·답장 메시지·영상 경로를 읽지 못해야 한다. Task 7 테스트 `NOTE-R11: 일부 쪽지 답장은 같은 그룹 제3자에게 0행, Storage도 거부`.
5. **[무시]를 앱이 꺼진 상태에서 누름** — iOS·Android에서 앱을 열지 않는 알림 버튼이 JS를 깨우지 못하면 무시가 서버에 가지 않는다. Task 6 테스트 `CHL-R22: 무시 응답은 dismiss를 부르고 실패하면 대기열에 남겨 다음 실행 때 보낸다`, 실기기 확인은 Task 10 Step 2(사람 몫).

## 앞 단계에서 받는 것
- M6: 디자인 시스템과 공용 컴포넌트(`components/ui.tsx`, `components/notice.tsx` 등), 리디자인된 채팅·설정·챌린지 만들기 화면.
- M7(#223, 셋로그식 기록): 가로 촬영 화면, 3초 고정 촬영, 글자 새김 모듈(기기에서 위쪽 글 + 메모를 영상에 새김). 이름은 M7 계획의 "다음 단계에 넘기는 것"에서 가져온다. Task 9만 기다린다.

## 파일 구조
| 경로 | 책임 |
|---|---|
| `supabase/migrations/20261123000801_remove_care_nudge.sql` | 챙겨주기·찌르기 표·함수·cron·알림 종류 삭제 |
| `supabase/migrations/20261123000802_notify_settings.sql` | `profiles.notify_*`, `public.push_allowed`, 발송 함수 거르기 |
| `supabase/migrations/20261123000803_direct_rooms.sql` | `groups.kind`, `direct_rooms`, 1대1 방 RPC·제약, GRP-R18 상한 제거 |
| `supabase/migrations/20261123000804_challenge_alarms.sql` | `challenge_alarms`, `challenge_alarm_runs`, 설정·무시 RPC, 1분 tick |
| `supabase/migrations/20261123000805_notes.sql` | `notes`, `note_recipients`, 메시지 종류, 보내기·답장 RPC, 보관·탈퇴 |
| `src/features/notify-settings/` | 내 설정 알림 스위치 |
| `src/features/direct/` | 1대1 방 열기·표시 |
| `src/features/challenge-alarms/` | 알림 편집기, 알림 버튼 처리 |
| `src/features/notes/` | 쪽지 보내기, 쪽지 메시지, 답장 촬영·대기열 연결 |
| `supabase/tests/{notify-settings,direct-rooms,challenge-alarms,notes}.test.ts` | DB 테스트 |

---

### Task 1: 챙겨주기·찌르기 걷어 내기

**Depends on:** M6

**Files:**
- Create: `supabase/migrations/20261123000801_remove_care_nudge.sql`
- Create: `supabase/tests/remove-care-nudge.test.ts`
- Delete: `src/features/care/`(전체), `app/(modals)/care-ack/`, `app/(modals)/care-new/`, `app/group/[id]/care/`, `supabase/tests/care-*.test.ts`(cron·dispatch·lifecycle·membership·reminders), `supabase/tests/nudges.test.ts`, 찌르기 파일 `src/features/social/{nudge.ts,nudge.test.ts,nudge-queries.ts,nudge-queries.test.ts,nudge-strings.ts,use-nudge.ts,use-nudge.test.ts,NudgeButton.tsx,NudgeButton.test.tsx}`
- Modify: `src/lib/push/notifications.ts`, `src/lib/push/route.ts`, `src/lib/push/payload.ts`(찌르기 카테고리·라우트 제거), `src/lib/push/index.ts`, `src/lib/push/{notifications,route,payload,index,hooks,presentation}.test.ts`, `src/features/social/index.ts`, `src/features/social/index.test.ts`, `src/features/social/queryKeys.ts`, `src/features/social/queryKeys.test.ts`, `src/features/social/ReactionChip.test.tsx`(주석), `src/features/my-records/entry.test.ts`, `app/_layout.tsx`(챙겨주기 카테고리·화면 등록), `app/group/[id]/index.tsx`(챙겨주기 구분), `app/challenge/[id]/index.tsx`(찌르기 버튼), `src/lib/database.types.ts`(다시 생성), `supabase/functions/_shared/expo.ts`, `supabase/functions/_shared/expo.test.ts`(찌르기 카테고리), `supabase/tests/account-deletion.test.ts`, `supabase/tests/blocks.test.ts`, `supabase/tests/group-admin.test.ts`, `supabase/tests/reports.test.ts`, `supabase/tests/media-retention.test.ts`(챙겨주기·찌르기 단언과 cron 목록의 `care-tick` 제거), `docs/generated/db-schema.md`(다시 생성)
- Modify(#231, 문서): `ARCHITECTURE.md`, `README.md`, `docs/specs/01-auth/design.md`, `docs/specs/02-groups/design.md`, `docs/specs/03-chat/design.md`, `docs/specs/07-care/design.md`, `docs/specs/08-social/design.md`

**Interfaces:**
- Produces: `push_outbox.kind`는 `('chat', 'activity', 'media_expiring', 'report')`만 허용(이후 Task가 종류를 더한다). cron 작업 `care-tick` 없음.

- [x] **Step 1: 실패 테스트** `supabase/tests/remove-care-nudge.test.ts`
  - `ADR-0033: care_reminders·care_stops·nudges 표가 없다` — `to_regclass('public.care_reminders')` 등이 null.
  - `ADR-0033: care_tick·send_nudge 함수가 없다` — `pg_proc`에 0행.
  - `ADR-0033: push_outbox kind는 nudge·care_*를 거부한다` — insert가 check 위반.
  - `ADR-0033: 계정 삭제는 챙겨주기 없이도 끝까지 된다` — 기존 `public.delete_account_data(p_user_id)` 호출 성공.
- [x] **Step 2:** `npm run test:db -- remove-care-nudge` → FAIL(표가 있음).
- [x] **Step 3:** 마이그레이션: cron `care-tick` 해제(`cron.unschedule`, 없으면 건너뜀), 챙겨주기·찌르기 함수·트리거·표 `drop ... cascade`, `push_outbox` kind check 다시 정의, 이를 부르던 함수(`delete_account_data`, 차단 거르기, `register_cron_jobs`)를 챙겨주기·찌르기 없이 `create or replace`(security definer·`search_path ''`·revoke 그대로).
  - 최신 정의 위치(2026-12-05 코드 기준): `delete_account_data` → `20261123000703_drop_comments.sql`(`care_reminders`·`care_stops`·`nudges` delete 줄), `register_cron_jobs` → `20261123000414_reports.sql`(`care-tick` 등록), `push_outbox_kind_check` → `20261123000414_reports.sql`(현재 `'chat','activity','nudge','media_expiring','care_reminder','care_status','report'`). 차단 거르기는 `send_nudge`·`care_blocked`(`20261123000413_blocks.sql`) 안에만 있어 그 함수를 지우면 끝난다(`messages_after_insert_push`는 챙겨주기·찌르기를 부르지 않음).
  - 지울 것: 표 `nudges`(`000104`), `care_reminders`·`care_stops`(`000201`), 함수 `send_nudge`·`nudge_targets`·`is_current_participant`(`000104`·`000413`·`000414`), `care_*`·`send_care`·`acknowledge_reminder`·`stop_care_from`·`resume_care_from`·`cancel_care`·`end_care_for_member`·`group_members_care_end`(트리거 `group_members_care_end_left`·`_delete`)·`is_active_member`(`000201`~`000207`). 지우기 전에 다른 함수가 부르는지 `grep`으로 확인한다.
  - 남길 것(챙겨주기 마이그레이션이 만들었지만 공용): `push_outbox.category_id` 칼럼(`000201`, Task 5가 씀), `push_outbox_after_insert_kick()`의 `app.push_kick_defer` 처리(`000203`, Task 5가 씀), `claim_push_batch()`(`000418`이 최신).
  - kind check를 다시 걸기 전에 `push_outbox`의 `nudge`·`care_*` 행을 지운다(앱 출시 전, 07-care requirements "데이터는 옮기지 않고 지운다").
- [x] **Step 4:** 앱 코드·라우트·테스트 삭제(기능을 없앤 것이라 그 기능의 테스트도 지운다, ADR-0033). 남은 참조가 없게 `grep -rn "care\|nudge\|찌르기\|챙겨주기" src app supabase/functions` → 0건(문서·마이그레이션 기록 제외).
- [x] **Step 5:** `npm run test:db` 전체와 `npm run verify -- --fast` 통과.
- [x] **Step 6:** 커밋 `refactor(m8): 챙겨주기·찌르기 걷어 내기(ADR-0033)`.
- [x] **Step 7 (#231):** 코드 설명 문서(Files의 `Modify(#231, 문서)` 목록)에서 챙겨주기·찌르기 설명을 지우거나 "없앰(ADR-0033)"으로 고친다. Step 6 커밋 전에 하고 같은 커밋에 넣는다. PR `## 이슈`에 `Closes #231`.

### Task 2: 알림 종류별 설정(SOC-R15, CHAT-R8)

**Depends on:** M8-T1

**Files:**
- Create: `supabase/migrations/20261123000802_notify_settings.sql`, `supabase/tests/notify-settings.test.ts`
- Create: `src/features/notify-settings/{index.ts,hooks.ts,hooks.test.ts,NotifySettings.tsx,NotifySettings.test.tsx,strings.ts}`
- Modify: `app/(modals)/settings.tsx`(스위치 3개 넣기), 채팅 푸시를 넣는 함수 `messages_after_insert_push`(바탕 정의는 최신인 `supabase/migrations/20261123000416_chat_images.sql:89-144`, 보안 검토)

**Interfaces:**
- Produces: `profiles.notify_chat`, `profiles.notify_challenge`, `profiles.notify_note` (boolean not null default true). `public.push_allowed(p_user uuid, p_kind text) returns boolean`(security definer, authenticated 실행 거부, 다른 발송 함수 안에서만 씀): `'chat'`→`notify_chat`, `'challenge_alarm'`→`notify_challenge`, `'note' | 'note_reply'`→`notify_note`, 그 밖(`activity` 등)→true(#224가 정함). RPC `public.set_notify_settings(p_chat boolean, p_challenge boolean, p_note boolean) returns void`. 앱 `useNotifySettings(): { chat: boolean; challenge: boolean; note: boolean; set(patch): Promise<void> }`.

- [x] **Step 1: 실패 테스트(DB)**
  - `SOC-R15: 기본은 세 가지 모두 켜짐`.
  - `SOC-R15: 본인만 자기 설정을 바꾼다`(다른 사람 행 update 0행, RPC는 `auth.uid()` 행만).
  - `CHAT-R8: notify_chat을 끈 멤버에게는 채팅 푸시가 outbox에 들어가지 않는다`(같은 방 다른 멤버는 들어감).
  - `SOC-R15: push_allowed는 authenticated가 직접 부를 수 없다`(anon도 거부).
  - `SOC-R15: 다른 사람의 알림 설정은 읽을 수 없다`(같은 그룹 멤버가 `profiles`의 `notify_*`를 select하면 0행, `public_profiles`에 그 칼럼 없음, 보안 검토).
- [x] **Step 2:** `npm run test:db -- notify-settings` → FAIL.
- [x] **Step 3:** 마이그레이션 작성: 칼럼, `push_allowed`, `set_notify_settings`, 채팅 enqueue 함수에 `and public.push_allowed(m.user_id, 'chat')` 조건. `push_allowed`는 `revoke execute ... from public, anon, authenticated`. `messages_after_insert_push`는 `000416` 정의에 조건 한 줄만 더한다.
- [x] **Step 4:** DB 테스트 PASS. 기존 `SOC-R6: 받는 사람이 보낸 사람을 차단했으면 chat·activity push_outbox 행을 만들지 않음`, `CHAT-R8: 사진 푸시도 보낸 사람·채팅 알림 끈 멤버·차단한 멤버에게는 가지 않음`도 통과.
- [x] **Step 5: 실패 테스트(앱)** `NotifySettings.test.tsx`: 스위치 3개(접근성 레이블 "채팅 알림", "챌린지 알림", "쪽지 알림", role switch), 누르면 `set({ chat: false })` 호출, 실패하면 원래 값으로 돌아가고 안내를 띄운다.
- [x] **Step 6:** 구현 후 `npm test -- notify-settings` PASS.
- [x] **Step 7:** 커밋 `feat(m8): 알림 종류별 설정(SOC-R15)`.

### Task 3: 1대1 방 DB(GRP-R18 없앰, GRP-R21~R23)

**Depends on:** M8-T1

**Files:**
- Create: `supabase/migrations/20261123000803_direct_rooms.sql`, `supabase/tests/direct-rooms.test.ts`
- Modify: `supabase/tests/groups.test.ts`(GRP-R18 10개 상한 단언을 "상한 없음"으로 바꿈, 수락 기준이 바뀐 것이라 약하게 만든 것이 아님)

**Interfaces:**
- Produces: `groups.kind text not null default 'group' check (kind in ('group','direct'))`. 표 `public.direct_rooms(group_id uuid pk references groups on delete cascade, user_low uuid, user_high uuid, closed_at timestamptz null)`, 부분 유일 인덱스 `(user_low, user_high) where closed_at is null`. RPC `public.find_direct_room(p_other uuid) returns uuid`(없으면 null, 만들지 않음), `public.ensure_direct_room(p_other uuid) returns uuid`(없으면 만들고 두 사람을 멤버로 넣음, 시스템 입장 메시지 없음). 둘 다 `authenticated`만.

- [x] **Step 1: 실패 테스트**
  - `GRP-R21: 같은 그룹 현재 멤버와만 만든다`(그룹을 같이 쓰지 않으면 `direct_not_shared_group`).
  - `GRP-R21: 차단 관계면 만들지 않는다`(상대가 나를 차단했으면 `direct_not_shared_group`, 내가 차단했으면 `direct_blocked`. 결정 M8-1대1 방 차단 사실 노출, #283).
  - `GRP-R21: 두 사람 사이에 열린 방은 하나`(A→B, B→A 두 번 불러도 같은 id, 동시 호출도 하나).
  - `GRP-R21: find_direct_room은 방을 만들지 않는다`.
  - `GRP-R22: 1대1 방에는 초대 코드를 만들 수 없고 세 번째 사람이 들어올 수 없다`.
  - `GRP-R22: 1대1 방은 이름 바꾸기·내보내기·위임·삭제가 거부된다`.
  - `GRP-R22: 함께 있던 그룹을 나가도 1대1 방은 남는다`.
  - `GRP-R23: 한 사람이 나가면 closed_at이 차고 남은 사람은 읽기만 된다`(메시지 insert 거부, select 됨).
  - `GRP-R23: 한 사람이 나간 뒤 ensure_direct_room은 새 방을 만든다`.
  - `GRP-R23: 둘 다 나가면 방과 메시지·챌린지가 지워진다`.
  - `GRP-R18: 그룹 11개째도 만들고 들어갈 수 있다`.
  - `GRP-R3: 1대1 방 메시지는 두 사람 밖에서 0행`.
  - (보안 검토) `GRP-R21: 함께 있던 그룹을 나간 사람과는 새로 만들지 않는다`.
  - (보안 검토) `GRP-R3: direct_rooms는 두 사람 밖에서 0행`.
  - (보안 검토) `SOC-R13: 1대1 방이 있는 사용자도 계정 삭제가 끝까지 된다`.
- [x] **Step 2:** `npm run test:db -- direct-rooms` → FAIL.
- [x] **Step 3:** 마이그레이션: 칼럼·표·인덱스·RPC, 기존 초대·owner 함수에 `kind = 'group'` 조건, 1대1 방 멤버 수 2 제한 트리거, 나가기 함수에서 `closed_at` 설정과 1대1 방 쓰기 거부(RLS insert 정책에 `not exists (closed direct room)`), GRP-R18 상한 트리거·함수 삭제. (보안 검토) 같은 그룹 확인은 `shares_group_with`(나간 멤버도 참)를 쓰지 않고 두 사람 모두 `left_at is null`이고 `kind = 'group'`인 그룹이 있는지로 본다. `direct_rooms`는 RLS를 켜고 select 정책 `is_group_member(group_id)`만 두며 쓰기 정책·grant는 두지 않는다. `check (user_low < user_high)`와 두 사람 단위 `pg_advisory_xact_lock` 뒤에 찾고 만든다. `kind = 'group'` 조건은 `lock_group_as_owner` 한 곳에 넣고 1대1 방 멤버는 둘 다 `member`다. `accept_invite`는 `20261123000401_group_admin.sql:248-312`를 바탕으로 상한 줄만 빼고, 메시지 insert 정책은 `20261123000416_chat_images.sql:50-62`를 바탕으로 조건만 더한다(`GRP-R20`·`GRP-R8`·`CHAT-R5` 테스트가 계속 통과해야 함). `direct_rooms`의 사용자 참조는 `on delete set null`(cascade면 방 행이 사라져 닫힘을 잃음). 1대1 방 `groups.name`은 null 허용이 필요하면 `kind = 'direct'`일 때만 null을 허용하는 check로 바꾼다.
- [x] **Step 4:** `npm run test:db` 전체 PASS.
- [x] **Step 5:** 커밋 `feat(m8): 1대1 방 DB와 그룹 수 상한 없앰(GRP-R18, R21~R23)`.

### Task 4: 1대1 방 앱과 알림 꺼짐 표시(GRP-R21, R24, CHAT-R17)

**Depends on:** M8-T3

**Files:**
- Create: `src/features/direct/{index.ts,queries.ts,queries.test.ts,room-title.ts,room-title.test.ts,OpenDirectButton.tsx,OpenDirectButton.test.tsx,errors.ts,errors.test.ts}`(errors는 Step 6)
- Modify: `src/features/chat/NotificationsOffBanner.tsx`·`.test.tsx`(문구 `알림이 꺼져 있어요. 알림을 받으려면 켜 주세요`, CHAT-R10), 그룹 목록 행·채팅 머리·멤버 목록 화면(M6이 만든 파일, `grep -rln "chat_muted" src app`), `src/features/chat`의 보내기 경로(1대1 방이 아직 없으면 `ensure_direct_room` 뒤 보냄)

**Interfaces:**
- Consumes: `find_direct_room`, `ensure_direct_room`(Task 3).
- Produces: `roomTitle(room: { kind: 'group' | 'direct'; name: string | null; partner?: { nickname: string; left: boolean; deleted: boolean } }): string` — direct면 상대 이름, 나감이면 `"<이름> (나감)"`, 탈퇴면 `"탈퇴한 사용자"`. `useDirectRoom(otherId): { roomId: string | null; ensure(): Promise<string> }`.

- [x] **Step 1: 실패 테스트** `room-title.test.ts`(세 경우), `OpenDirectButton.test.tsx`(멤버 행의 "1대1 채팅" 버튼을 누르면 방이 있으면 그 방으로, 없으면 빈 방 화면으로 가고 `ensure`는 첫 보내기 전까지 부르지 않음), 그룹 목록 행 테스트에 `CHAT-R17: chat_muted면 "알림 꺼짐" 아이콘과 접근성 레이블`, 채팅 머리 테스트에 같은 단언. ★(보안 검토) `CHAT-R17: 상대만 채팅 알림을 끈 1대1 방에는 "알림 꺼짐"이 보이지 않는다`(내 행만 읽는지 쿼리에서 단언), `GRP-R21: 방이 없으면 빈 방 화면으로 가고 첫 보내기 전까지 ensure를 부르지 않는다`.
- [x] **Step 2:** `npm test -- direct` → FAIL.
- [x] **Step 3:** 구현. 1대1 방 설정 화면에는 채팅 알림 끄기와 나가기만 보인다(초대·이름·멤버 관리 숨김). ★(보안 검토) 그룹 목록과 채팅 머리의 "알림 꺼짐" 데이터는 내 멤버 행에서만 읽는다.
- [x] **Step 4:** PASS, `npm run verify -- --fast`.
- [x] **Step 5:** 커밋 `feat(m8): 1대1 방 열기·표시, 알림 꺼짐 표시(GRP-R21, R24, CHAT-R17)`.
- [x] **Step 6 (#284):** Step 3 구현에서 1대1 방을 열 수 없을 때(`direct_not_shared_group`·`direct_blocked`) 앱 문구는 차단 사실이 드러나지 않게 중립으로 하나만 쓴다(이슈 제안: `지금은 1대1 채팅을 열 수 없어요`). "같은 그룹에 없어요"·"차단" 문구는 쓰지 않는다(SOC-R12). 문구는 스펙에 없으므로 결정 요청으로 확정한다. 테스트 `SOC-R12: 1대1 방을 열 수 없을 때 차단·같은 그룹 아님 모두 같은 문구`. PR `## 이슈`에 `Closes #284`.

### Task 5: 챌린지 알림 DB(CHL-R19~R21, R23)

**Depends on:** M8-T2

**Files:**
- Create: `supabase/migrations/20261123000804_challenge_alarms.sql`, `supabase/tests/challenge-alarms.test.ts`

**Interfaces:**
- Consumes: `push_allowed`(Task 2), 기존 `day_key_of`, 기록 제한 규칙, `app_now()`.
  - 기록 제한은 따로 된 판단 함수가 없다(2026-12-06 코드 기준). `records_before_insert`(`20261123000005_records.sql:164-194`) 안에 그대로 있다: `per_day`면 그 `day_key` 기록 수 ≥ `value`, `interval`이면 `captured_at` ± `value`시간 안에 기록이 있으면, 시스템 상한은 하루 30개(`daily_cap_reached`). tick의 "기록 제한 다 채운 사람" 판단은 이 마이그레이션에서 같은 규칙의 helper(예: `public.record_limit_full(p_challenge_id uuid, p_user_id uuid, p_at timestamptz) returns boolean`, 실행 권한 회수)로 만들어 쓴다. `records_before_insert`는 고치지 않는다.
  - `messages.system_kind`는 인라인 check `('activity','notice')`뿐이다(`20261123000003_groups.sql:59`, 이름은 자동). `'alarm_changed'`를 쓰려면 그 check를 다시 건다. 채팅 푸시 트리거 `messages_after_insert_push`의 최신 정의는 `20261123000803_direct_rooms.sql:412`이고 system 메시지는 `system_kind = 'activity'`일 때만 푸시하므로 `alarm_changed`는 푸시가 나가지 않는다(테스트로 확인).
- Produces:
  - 표 `challenge_alarms(id uuid pk, challenge_id uuid, weekdays smallint[] not null, at_time time not null)`, check: 요일 1~7개·각 1~7·중복 없음, `at_time`의 초 = 0. 트리거: 챌린지당 3개, 같은 챌린지에서 요일이 겹치고 시각이 같은 알림 거부.
  - `challenges.alarm_repeat_interval_min int null check (in (10,20,30,60))`, `challenges.alarm_repeat_count int null check (between 1 and 3)`, 둘 다 null이거나 둘 다 값.
  - 표 `challenge_alarm_runs(id uuid pk, alarm_id uuid, user_id uuid, day_key date, sent_count int, next_at timestamptz null, stopped text null check (in ('recorded','dismissed','changed','done')))`, unique `(alarm_id, user_id, day_key)`. RLS: 본인 행만 select.
  - RPC `set_challenge_alarms(p_challenge_id uuid, p_alarms jsonb, p_repeat_interval_min int, p_repeat_count int) returns void` — 현재 멤버(`left_at is null`)이면서 만든 사람이거나 그룹 owner만(`can_manage_challenge`와 같은 조건, 보안 검토 ★), 전부 바꿔 쓰고 진행 중 run을 `changed`로 멈추고 안내 system 메시지(`system_kind = 'alarm_changed'`, 푸시 없음, 본문 제목은 기본 제목 `challenges.title`, 보안 검토 ★)를 남김. 챌린지 만들기에서도 같은 RPC를 만든 직후 부른다(안내 메시지는 처음 만들 때 남기지 않음).
  - RPC `dismiss_challenge_alarm(p_run_id uuid) returns void` — 본인 run만, 이미 멈췄으면 아무것도 안 함.
  - `challenge_alarm_tick() returns jsonb` + cron `challenge-alarm-tick`(`* * * * *`), `care_tick`처럼 `app.push_kick_defer`를 쓰고 넣은 게 있으면 `kick_send_push()`. 대상 참여자는 그 그룹 현재 멤버(`group_members.left_at is null`)만이고 다시 알림 회차에도 다시 확인한다(보안 검토 ★). 첫 알림: KST 지금 시각의 요일·시:분이 맞는 알림마다 대상 참여자의 run을 `on conflict do nothing`으로 만들고 push. 다시 알림: `next_at <= now`인 run을 `for update skip locked`로 집어 보냄. 보낼 때마다 "보내지 않는 사람" 조건(Global Constraints, CHL-R20)을 다시 보고 해당하면 `recorded`/`done`으로 멈춤. `push_outbox.kind = 'challenge_alarm'`, `category_id = 'challenge_alarm'`, data `{ type: 'challenge_alarm', runId, challengeId, groupId }`.
  - 기록 insert 트리거에서 그 참여자·챌린지·`day_key`의 진행 중 run을 `recorded`로 멈춤.
  - 두 표 모두 select 정책만 두고 직접 쓰기는 거부한다. `challenge_alarms.challenge_id`, `challenge_alarm_runs.alarm_id`·`user_id` 참조는 `on delete cascade`(보안 검토 ★).

- [x] **Step 1: 실패 테스트**(`app_now()`를 고정해 시각을 정함)
  - `CHL-R19: 알림 4개째는 거부`, `CHL-R19: 같은 요일·시각 겹침 거부`, `CHL-R19: 간격 15분·횟수 4·한쪽만 null 거부`.
  - `CHL-R23: 만든 사람·owner가 아니면 set_challenge_alarms 거부`, `CHL-R23: 바꾸면 안내 메시지 1건, 진행 중 run은 changed`.
  - `CHL-R20: 월 08:00 알림은 월 08:00 KST tick에서 참여자마다 push 1건, 제목은 custom_title 우선`.
  - `CHL-R20: tick을 같은 시각에 두 번 불러도 푸시는 1건`.
  - `CHL-R20: 월 02:00 알림은 전날 day_key 기록이 있으면 보내지 않는다`.
  - `CHL-R20: 오늘 기록한 사람·기록 제한 다 채운 사람·notify_challenge 끈 사람·시작 전/끝난 챌린지는 보내지 않는다`.
  - `CHL-R20: chat_muted여도 보낸다`, `CHL-R20: 예산형도 보낸다`.
  - `CHL-R21: 10분 간격 2번이면 08:10, 08:20에 더 보내고 08:30에는 done`.
  - `CHL-R21: 08:05에 기록하면 08:10 다시 알림 없음(recorded)`.
  - `CHL-R21: dismiss 뒤 다시 알림 없음, 다음 날 알림은 옴`, `CHL-R21: 남의 run은 dismiss 못함`.
  - `CHL-R21: 다시 알림 끔이면 첫 알림만`.
  - `SEC: challenge_alarm_tick은 authenticated가 부를 수 없다`, `SEC: 다른 그룹 사용자는 challenge_alarms 0행`.
  - 보안 검토 ★: `CHL-R23: 그룹을 나간 만든 사람은 set_challenge_alarms 거부`, `CHL-R20: 그룹을 나간(내보내진) 참여자에게는 보내지 않는다`, `CHL-R23: 안내 메시지는 기본 제목을 쓴다(바꾼 사람의 내 제목이 아님)`, `CHL-R20: 내 제목이 없는 참여자는 기본 제목을 받는다`, `SEC: challenge_alarms·challenge_alarm_runs 직접 insert/update/delete 거부`, `SEC: 같은 그룹 다른 사용자는 challenge_alarm_runs 0행`, `SOC-R13: 챌린지 알림 회차가 있는 사용자도 계정 삭제가 끝까지 된다`.
- [x] **Step 2:** `npm run test:db -- challenge-alarms` → FAIL.
- [x] **Step 3:** 마이그레이션 구현(`push_outbox` kind에 `'challenge_alarm'` 추가, `register_cron_jobs`에 작업 추가). 기준 정의(2026-12-06 코드 기준, `000802`·`000803`은 둘 다 다시 만들지 않음): `push_outbox_kind_check`는 `20261123000801_remove_care_nudge.sql:23-25`의 `('chat','activity','media_expiring','report')`, `register_cron_jobs`는 같은 파일의 작업 6개(`return 6`) 정의 — 여기에 `challenge-alarm-tick`을 더해 7개로 한다. `messages.system_kind` check에 `'alarm_changed'` 추가.
- [x] **Step 4:** `npm run test:db` 전체 PASS.
- [x] **Step 5:** 커밋 `feat(m8): 챌린지 알림 DB와 1분 예약 작업(CHL-R19~R21, R23)`.

### Task 6: 챌린지 알림 앱(CHL-R19, R22, R23)

**Depends on:** M8-T5

**Files:**
- Create: `src/features/challenge-alarms/{index.ts,schema.ts,schema.test.ts,AlarmEditor.tsx,AlarmEditor.test.tsx,mutations.ts,mutations.test.ts,notification.ts,notification.test.ts,dismiss-queue.ts,dismiss-queue.test.ts,strings.ts}`
- Modify: 챌린지 만들기·수정 화면(`app/(modals)/challenge-new`, `app/(modals)/challenge-edit`), `src/lib/push/notifications.ts`·`route.ts`·`payload.ts`(카테고리 등록과 라우팅)

**Interfaces:**
- Consumes: `set_challenge_alarms(p_challenge_id, p_alarms jsonb, p_repeat_interval_min, p_repeat_count)`, `dismiss_challenge_alarm(p_run_id)`(Task 5, `supabase/migrations/20261123000804_challenge_alarms.sql:244,379`). 푸시 data는 `{ kind: 'challenge_alarm', runId, challengeId, groupId }`(`type` 아님). 서버 helper `record_limit_full`은 앱에서 부를 수 없다(실행 회수, 같은 파일 :163).
- Produces: `alarmSchema`(zod): `{ alarms: { weekdays: number[]; time: 'HH:MM' }[] (≤3); repeat: null | { intervalMin: 10|20|30|60; count: 1|2|3 } }`. 카테고리 `CHALLENGE_ALARM_CATEGORY = 'challenge_alarm'`, 버튼 `record`(앱 열기, "기록하기"), `dismiss`(앱 열지 않음, "무시"). `challengeAlarmResponse(resp): { type: 'open'; href: string } | { type: 'dismiss'; runId: string } | null`.

- [x] **Step 1: 실패 테스트**
  - `schema.test.ts`: 4개 거부, 요일 0개 거부, 간격 15 거부, 겹침 거부.
  - `AlarmEditor.test.tsx`: 알림 추가는 3개에서 막힘, 요일 칩·시각 고르기에 접근성 레이블, 다시 알림 "끔 / 10·20·30·60분 / 1~3번" 고르기, 안내 문구 `새벽 4시 전 알림은 전날 기록을 알려요`가 보임.
  - `notification.test.ts`: `record` → 촬영 화면 경로, 기록할 수 없으면 챌린지 탭(찌르기에서 쓰던 판단 재사용), 본문 탭 → 같음, `dismiss` → `{ type: 'dismiss', runId }`.
  - `dismiss-queue.test.ts`: `CHL-R22: 무시 응답은 dismiss를 부르고 실패하면 대기열에 남겨 다음 실행 때 보낸다`.
- [x] **Step 2:** `npm test -- challenge-alarms` → FAIL.
- [x] **Step 3:** 구현. 만들기 화면은 알림을 선택 절로 두고(원칙 16 깊이 안 늘림), 수정 화면은 만든 사람·owner에게만 보인다.
- [x] **Step 4:** PASS, `npm run verify -- --fast`.
- [x] **Step 5:** 커밋 `feat(m8): 챌린지 알림 편집과 알림 버튼(CHL-R19, R22, R23)`.
- [x] **Step 6:** #291: `docs/specs/04-challenges/requirements.md` CHL-R23에 "만든 사람 말고 그룹 현재 멤버인 참여자가 없으면 안내 메시지를 남기지 않는다" 한 줄을 더한다(사람이 결정 B로 정함, PR #289 동작과 맞춤). 수락 기준 문서라 PR은 사람이 머지하거나 승인한다. 커밋 `docs(m8): CHL-R23 안내 생략 예외 반영(#291)`. PR `## 이슈`에 `Closes #291`.

### Task 7: 쪽지 DB(NOTE-R1~R12)

**Depends on:** M8-T3, M8-T2, M8-T5

**Files:**
- Create: `supabase/migrations/20261123000805_notes.sql`, `supabase/tests/notes.test.ts`
- Modify: `supabase/tests/account-deletion.test.ts`(쪽지 삭제 단언 추가)

**Interfaces:**
- Consumes: `ensure_direct_room`(Task 3), `push_allowed`(Task 2), 기존 차단 판단 함수, 기록 영상 만료 작업(`expire_record_media`), Storage 경로 규칙(`<group_id>/...`).
  - 기준 정의(2026-12-08 코드 기준, 다시 만들 때 이 파일 정의를 바탕으로 한다):
    - `push_outbox_kind_check`: `20261123000804_challenge_alarms.sql:112-114` — `('chat','activity','media_expiring','report','challenge_alarm')`. `'note'`·`'note_reply'`를 더해 다시 건다(`challenge_alarm`을 빠뜨리지 않는다).
    - `messages.type` check: `20261123000003_groups.sql:54` 인라인(이름 자동 `messages_type_check`, `('text','image','system')`). `messages.system_kind` check 최신은 `000804:118-120`(`activity`·`notice`·`alarm_changed`)이고 쪽지는 건드리지 않는다.
    - `messages_after_insert_push`: `20261123000803_direct_rooms.sql:412`(000804는 다시 만들지 않음).
    - `push_allowed(p_user, p_kind)`: `20261123000802_notify_settings.sql:21`(`'note'`·`'note_reply'` 모두 `notify_note`, 프로필 없으면 true).
    - `register_cron_jobs`: `000804:538-560`(작업 7개, `return 7`). 쪽지는 새 cron이 없으면 다시 만들지 않는다. 다시 만들면 7개를 모두 남긴다.
    - `delete_account_data`: `20261123000801_remove_care_nudge.sql:59`. `expire_record_media`: `20261123000404_media_retention.sql:5`. `notify_media_expiring`: `20261123000105_media_expiring.sql:6`. `unread_counts`: `20261123000102_chat_write.sql:93`.
    - 차단: `has_blocked(p_blocker, p_blocked)`(`20261123000413_blocks.sql:53`), 닫힌 1대1 방: `is_closed_direct_room(gid)`(`000803:43`).
    - 마이그레이션 번호 `000805`는 비어 있다(`000801`~`000804` 사용).
- Produces:
  - 표 `notes(id uuid pk, room_id uuid references groups, sender_id uuid, body text check (char_length(trim(body)) between 1 and 50), audience text check (in ('all','some','direct')), created_at, expires_at = created_at + 24h, message_id uuid)`.
  - 표 `note_recipients(note_id uuid, recipient_id uuid, client_id uuid null unique, video_path text null, memo text null check (memo is null or char_length(trim(memo)) between 1 and 40), captured_at timestamptz null, replied_at timestamptz null, reply_message_id uuid null, primary key (note_id, recipient_id))`.
  - `messages.type`에 `'note'`, `'note_reply'` 추가, `messages.note_id uuid null`.
  - RPC `send_note(p_room_id uuid, p_body text, p_recipient_ids uuid[]) returns jsonb` — `p_recipient_ids`가 null이면 전체. 결과 `{ sent: uuid[], skipped: { user_id: uuid, reason: 'pending' | 'daily_limit' }[] }`. 받는 사람이 보낸 사람을 차단했으면 쪽지를 평소처럼 만들고(제한에도 셈) 그 사람에게 푸시만 보내지 않는다. 보낸 사람이 차단했거나, 일부 쪽지에서 열린 1대1 방이 없는데 받는 사람이 차단했으면 `sent`에 넣되 쪽지를 만들지 않는다(NOTE-R12, ADR-0038). 전체·1대1은 그 방에 note 하나, 일부는 받는 사람마다 `ensure_direct_room` 뒤 note 하나.
  - RPC `submit_note_reply(p_note_id uuid, p_client_id uuid, p_video_path text, p_memo text, p_captured_at timestamptz) returns uuid`(reply message id) — 받는 사람 본인, 한 번, `captured_at <= expires_at`, `app_now() <= captured_at + 24h`, 방 멤버·차단 확인, 같은 `client_id`면 같은 결과.
  - 푸시: 쪽지 `kind 'note'`(받는 사람, `push_allowed`), 답장 `kind 'note_reply'`(보낸 사람), 전체 쪽지 답장은 나머지 멤버에게 채팅 푸시 규칙. data `{ kind: 'note', noteId, roomId }`, `{ kind: 'note_reply', noteId, roomId }`(종류 키는 `kind`, M8-T5 결정·`src/lib/push/payload.ts` `pushDataSchema`).
  - 보관: `expire_record_media`가 답장 영상도 1년 뒤 지움(`notify_media_expiring`에는 넣지 않음). 탈퇴: 보낸 쪽지와 찍은 답장 영상 삭제.
  - (보안 검토 ★) 답장 영상 경로 `{note.room_id}/notes/{note_id}/{uid}-{client_id}.mp4`(`records` 버킷). `submit_note_reply`는 `p_video_path`가 이 값과 정확히 같을 때만 받는다. Storage insert·update 정책은 답장 전용 규칙(받는 사람 본인, 방 현재 멤버, 답장 저장 전만)으로 따로 두고 `records_object_path_ok`는 느슨하게 만들지 않는다. `send_note`는 차단 확인을 `ensure_direct_room`보다 먼저 한다. 탈퇴 때 보낸 쪽지에 달린 모든 답장 영상도 `storage_deletions`에 넣는다. `notes.room_id`·`note_recipients.note_id`는 `on delete cascade`.

- [x] **Step 1: 실패 테스트**
  - `NOTE-R1: 전체 쪽지는 보내는 순간 현재 멤버(본인 제외) 모두가 받는 사람`, `NOTE-R1: 방 멤버가 아닌 받는 사람·본인은 거부`.
  - `NOTE-R2: 전체 쪽지는 그룹 채팅에 note 메시지 1건`, `NOTE-R2: 일부 쪽지는 받는 사람마다 1대1 방에 1건(방이 없으면 만듦)`.
  - `NOTE-R3: 51자·공백만 거부`.
  - `NOTE-R4: notify_note 끈 받는 사람은 push 없음, chat_muted여도 push 있음`.
  - `NOTE-R6: 두 번째 답장 거부`, `NOTE-R5: 같은 client_id 답장은 한 번만`.
  - `NOTE-R7: 기한 안에 찍고 기한 뒤에 올린 답장은 받는다`, `NOTE-R7: 기한 뒤에 찍은 답장은 거부`, `NOTE-R7: 찍은 지 24시간 넘어 올린 답장은 거부`, `NOTE-R7: 나간 사람·차단 관계 답장 거부`.
  - `NOTE-R8: 답장하면 보낸 사람에게 note_reply push 1건, 전체 쪽지면 나머지 멤버에게 chat push, 보낸 사람은 chat push 없음`.
  - `NOTE-R9: 답 안 한 쪽지가 있으면 그 사람은 skipped pending`, `NOTE-R9: 하루 11번째는 skipped daily_limit`, `NOTE-R9: 기한 지나면 다시 보낼 수 있다`.
  - `NOTE-R11: 일부 쪽지 답장은 같은 그룹 제3자에게 0행, Storage도 거부`.
  - `NOTE-R12: 받는 사람이 보낸 사람을 차단해도 쪽지는 만들어지고 접혀 보이며 그 사람에게 푸시가 없다`, `NOTE-R12: 차단한 받는 사람에게 간 쪽지도 보내기 제한에 평소처럼 센다`, `NOTE-R12: 열린 1대1 방이 있으면 차단한 받는 사람에게도 일부 쪽지가 그 방에 만들어진다`, `NOTE-R12: 1대1 방이 없는데 받는 사람이 차단했으면 일부 쪽지는 만들지 않고 결과는 sent`, `NOTE-R12: 보낸 사람이 받는 사람을 차단했으면 note 없음, 결과는 sent`(결정 M8-쪽지 차단 숨김 C로 바꿈).
  - `NOTE-R10: 1년 지난 답장 영상은 정리 작업이 지우고 만료 알림 수에는 세지 않는다`.
  - `SOC-R13: 탈퇴하면 보낸 쪽지와 찍은 답장 영상이 지워진다`.
  - `CHAT-R16: note 메시지는 받는 쪽 안 읽은 수에 1로 센다`.
  - `SEC: notes·note_recipients 직접 insert/update 거부, RPC는 anon 거부`.
  - (보안 검토 ★) `NOTE-R5: 영상 경로가 규칙과 다르면 거부, 받는 사람이 아니면 거부`, `NOTE-R6: 저장된 답장 영상 파일은 덮어쓸 수 없다`, `NOTE-R1: 방 멤버가 아닌 사람이 보낸 쪽지는 거부되고 push_outbox 행이 없다`, `SEC: 사용자는 note·note_reply 메시지와 note_id를 직접 넣을 수 없다`, `SOC-R13: 쪽지가 있는 방의 마지막 멤버도 계정 삭제가 끝까지 되고 답장 영상 prefix가 정리 예약된다`.
- [x] **Step 2:** `npm run test:db -- notes` → FAIL.
- [x] **Step 3:** 마이그레이션 구현. 다시 거는 제약·함수는 위 Consumes의 기준 정의(`push_outbox_kind_check`는 `000804`, `messages_after_insert_push`는 `000803`, `delete_account_data`는 `000801`)를 바탕으로 한다.
- [x] **Step 4:** `npm run test:db` 전체 PASS.
- [x] **Step 5:** 커밋 `feat(m8): 쪽지 DB(NOTE-R1~R12)`.

### Task 8: 쪽지 보내기와 쪽지 메시지(NOTE-R1~R4, R8, R9, R13, CHAT-R16)

**Depends on:** M8-T7, M8-T4

**Files:**
- Create: `src/features/notes/{index.ts,schema.ts,schema.test.ts,send.ts,send.test.ts,NoteComposer.tsx,NoteComposer.test.tsx,NoteMessage.tsx,NoteMessage.test.tsx,note-state.ts,note-state.test.ts,strings.ts}`
- Modify: `src/features/chat/Composer.tsx`(쪽지 버튼), `src/features/chat/MessageList.tsx`·`MessageBubble.tsx`(note·note_reply 표시), `src/features/chat/queries.ts`·`message-cache.ts`(`type`에 `note`·`note_reply`, `note_id` 칼럼), `src/features/chat/ChatRoom.tsx`(쪽지 작성 연결), `src/lib/push/route.ts`·`payload.ts`(쪽지·답장 푸시 이동)

**Interfaces:**
- Consumes: `send_note`(Task 7), 1대1 방 `useDirectRoom`(Task 4).
  - 실제 이름(2026-12-08 코드 기준): `send_note(p_room_id uuid, p_body text, p_recipient_ids uuid[]) returns jsonb`(`20261123000805_notes.sql:188`). 결과 `skipped` 항목 키는 `user_id`(snake)라 앱에서 `userId`로 바꾼다. 오류 메시지 `invalid_note_body`·`not_member`·`direct_closed`·`invalid_recipients`(`000805:209-260`).
  - 채팅 읽기: 뷰 `chat_messages`(`000805:72-82`)에 `note_id`가 생겼고 `is_blocked_sender`는 `is_blocked_by_me(sender_id)`라 쪽지도 그대로 접힌다. 지금 `src/features/chat/queries.ts:18,28`의 칼럼 목록·`type` zod enum은 `text`·`image`·`system`뿐이라 note 행이 오면 파싱이 실패한다. `message-cache.ts:9`의 `ChatMessage.type`도 같이 넓힌다.
  - 푸시: `src/lib/push/payload.ts`의 `pushDataSchema`(`kind` 판별)에 `note`·`note_reply`(`noteId`, `roomId`)가 아직 없다. 전체 쪽지 답장의 다른 멤버 푸시는 `{ kind: 'chat', groupId }`라 기존 라우트를 탄다.
  - 1대1 방: `src/features/direct` 공개 이름 `useDirectRoom(otherId): { roomId, ensure() }`(`hooks.ts:20`). 방이 아직 없는 빈 방 화면 `app/direct/[userId].tsx`는 `Composer`를 쓰지만 `roomId`가 없으므로 쪽지 보내기는 방이 있을 때만 붙이거나 `ensure()` 뒤에 부른다(열기만으로 방을 만들지 않는다, GRP-R21 보안 결정). `src/lib/database.types.ts`는 `notes`·`note_recipients`·`messages.note_id`까지 생성돼 있다.
- Produces: `noteState(recipient, now): 'waiting' | 'replied' | 'expired'`. `sendNote(roomId, body, recipientIds | null): Promise<{ sent: string[]; skipped: { userId: string; reason: 'pending' | 'daily_limit' }[] }>`. 푸시 이동: `note` → `/(modals)/note-reply/<noteId>`(Task 9가 만듦, 답할 수 없으면 그 방), `note_reply` → 그 방 채팅.

- [x] **Step 1: 실패 테스트**
  - `NoteComposer.test.tsx`: 그룹 방에서는 받는 사람 고르기(전체 / 사람 여러 명), 1대1 방에서는 고르기 없음, 50자 넘으면 보내기 막힘, `skipped`가 있으면 빠진 사람과 이유 안내.
  - `note-state.test.ts`: 세 상태.
  - `NoteMessage.test.tsx`: 받는 사람에게만 [답장하기], 상태 문구(`답장 시간이 지났어요` 포함)와 접근성 레이블, 큰 글씨에서 글이 잘리지 않음(`numberOfLines` 없음), 보낸 사람을 차단한 사람에게는 쪽지가 "차단한 사용자의 메시지"처럼 접혀 보이고 [답장하기]가 없음(`is_blocked_sender`, NOTE-R12, ADR-0038).
  - 푸시 라우트 테스트: `note`·`note_reply` 이동.
  - (보안 검토 ★) `NOTE-R12: Realtime으로 온 차단한 사람의 note 메시지도 접혀 보이고 [답장하기]가 없다`(접기 판정이 종류 분기보다 먼저), `GRP-R21: 빈 1대1 방에서 쪽지 작성 창을 열기만 하면 ensure를 부르지 않는다`.
- [x] **Step 2:** `npm test -- notes` → FAIL.
- [x] **Step 3:** 구현.
- [x] **Step 4:** PASS, `npm run verify -- --fast`.
- [x] **Step 5:** 커밋 `feat(m8): 쪽지 보내기와 채팅 속 쪽지(NOTE-R1~R4, R8, R9, R13, CHAT-R16)`.

### Task 9: 쪽지 답장 촬영·올리기(NOTE-R5~R7, R10)

**Depends on:** M8-T8, M7

**Files:**
- Create: `app/(modals)/note-reply/[noteId].tsx`, `src/features/notes/{reply-job.ts,reply-job.test.ts,reply-flow.ts,reply-flow.test.ts,ReplyCamera.tsx,ReplyCamera.test.tsx}`
- Modify: 기록 대기열(`src/features/records/upload-queue-instance.ts`, `jobs-store.ts`)에 쪽지 답장 작업 종류 추가

**Interfaces:**
- Consumes: M7의 가로 3초 촬영 화면과 새김 함수(M7 계획 "다음 단계에 넘기는 것"의 이름: 가로 촬영 화면 `topText` prop(M7-T2), `captionParts(clip, fields, topText)`·`ClipCaption`(M7-T3, `src/features/reel/caption.ts`), `merge([{ uri, overlayUri }], { width: 1280, height: 720, ... })`(M7-T4), `MergeDeps.renderCaption`(M7-T5)), 기록 대기열, `submit_note_reply`(Task 7). 2026-12-05 기준 main에는 M7-T1·T3·T6~T10만 머지돼 있고 T2·T4·T5는 아직이다.
- Produces: 대기열 작업 `{ kind: 'note_reply'; noteId; clientId; localVideoPath; memo: string | null; capturedAt }`. Storage 경로 `<roomId>/notes/<noteId>/<userId>-<clientId>.mp4`.

- [ ] **Step 1: 실패 테스트**
  - `ReplyCamera.test.tsx`: 위쪽에 쪽지 글이 보임, 3초 고정, 갤러리 버튼 없음, 다시 찍기, 메모 40자.
  - `reply-flow.test.ts`: 새김 함수에 `{ top: 쪽지 글, memo }`를 넘김, 기한 지난 쪽지는 촬영 화면 대신 방으로.
  - `reply-job.test.ts`: `NOTE-R5: 같은 client_id로 두 번 올려도 submit은 같은 결과`, 오프라인이면 대기열에 남고 다시 시도, 서버가 기한·중복으로 거부하면 재시도하지 않고 안내.
- [ ] **Step 2:** `npm test -- notes` → FAIL.
- [ ] **Step 3:** 구현(새김은 기기에서, 원칙 8).
- [ ] **Step 4:** PASS, `npm run verify` 전체.
- [ ] **Step 5:** 커밋 `feat(m8): 쪽지 답장 촬영과 올리기(NOTE-R5~R7, R10)`.
- [ ] **Step 6 (#252):** Step 3 구현 전에 `plan-security` review(Task 9)에서 쪽지 글(`topText`)을 새기는 때(찍을 때 / 합칠 때)와 범위(저장·공유 영상에 남길지)를 확인하고, 스펙에 없는 판단이면 결정 요청으로 올린다(동작 변경이라 작업자가 정하지 않음). PR `## 이슈`에 `Closes #252`.
- [ ] **Step 7 (#298):** 쪽지 답장 영상(`messages.type = 'note_reply'`, 본문 null)을 채팅 답장으로 붙이면 인용 줄이 빈칸이다(`src/features/chat/reply.ts:102`). 인용 줄 문구는 스펙에 없으니 결정 요청으로 정한 뒤 `reply.ts` 인용 보기에 종류 분기와 테스트를 더한다. PR `## 이슈`에 `Closes #298`.

### Task 10: 완료 판정 [HUMAN-GATE: device, mac]

**Depends on:** M8-T1~T9, M8-T11, M8-T12

- [ ] **Step 1:** Android 에뮬레이터에서 챌린지 알림(첫 알림·다시 알림·[기록하기]·[무시]), 쪽지 전체·일부·1대1, 답장 새김, 알림 설정 3개, 알림 꺼짐 표시를 확인하고 캡처를 PR에 붙인다(실제 서버 데이터는 가린다).
- [ ] **Step 2:** 실기기 확인: 앱이 꺼진 상태에서 [무시]가 서버에 가는지(Review Focus 5), 쪽지 푸시 → 촬영 화면이 2번 안에 열리는지. [HUMAN-GATE: device]
- [ ] **Step 3:** iOS 새김·알림 버튼 확인(Mac 빌드). [HUMAN-GATE: mac]
- [ ] **Step 4:** 계획 헤더를 `**상태:** 완료`로 바꾸고 `plan-cascade`로 이후 계획을 고친다.

### Task 11: 끝나지 않은 챌린지 참여 5개 상한(#285)

**Depends on:** M8-T1

**Files:**
- Modify: `docs/specs/04-challenges/requirements.md`(새 수락 기준 `CHL-R24`·`CHL-R25`), `docs/specs/02-groups/requirements.md`(GRP-R10·R13·R23), `docs/design-docs/decisions/README.md`, `src/features/challenges/strings.ts`·`errors.ts`·`errors.test.ts`, `src/features/groups/strings.ts`(나가기·내보내기 확인 본문)와 내보내기 확인 창을 띄우는 곳·그 테스트
- Create: `docs/design-docs/decisions/ADR-0040-challenge-participation-limit.md`, `supabase/migrations/20261123000806_challenge_participation_limit.sql`(번호는 그때 빈 번호), `supabase/tests/challenge-participation-limit.test.ts`

**Interfaces:**
- Produces: 거절 이유 `challenge_participation_limit`(참여 행 insert 트리거, 참여하기·만들기 둘 다), `challenge_end_in_past`(지난 종료일로 만들기), `challenge_ended`(끝난 챌린지 종료일 바꾸기, 기존 코드 재사용). 나가기·내보내기(1대1 방 포함) 때 그 방의 끝나지 않은 참여 행 삭제.

- [x] **Step 1:** 2026-12-06 사람 결정(#285)을 수락 기준과 ADR로 쓴다: 한 사람이 끝나지 않은(진행 중·시작 전) 챌린지에 모든 방 합쳐 최대 5개까지 참여, 넘으면 참여하기·만들기 모두 DB가 거부. 2026-12-08 결정("M8-챌린지 5개 상한 세부")으로 범위가 넓어졌다: 나가기·내보내기(1대1 방 포함) 때 그 방의 끝나지 않은 참여도 끝냄(GRP-R10·R13·R23), 지난 종료일로 만들기·끝난 챌린지 기간 늘리기 막음(CHL-R25), 확인 창 문구. ADR-0040. 수락 기준을 바꾸는 PR이라 사람 확인 PR로 올린다(CLAUDE.md "사람에게 올리는 것" 1). 이 Step이 머지되기 전에는 Step 2 이후를 시작하지 않는다.
- [x] **Step 2: 실패 테스트** `CHL-R24: 끝나지 않은 챌린지 5개에 참여 중이면 6번째 참여는 거부`, `CHL-R24: 끝나지 않은 챌린지 5개에 참여 중이면 새 챌린지 만들기도 거부`, `CHL-R24: 끝난 챌린지는 세지 않는다`, `CHL-R24: 여러 방 참여를 합쳐 센다`, `CHL-R24: 동시에 참여해도 5개를 넘지 않는다`, `CHL-R24: 시작 전 챌린지도 센다`(보안 검토 ★, 시작일이 미래인 챌린지 5개에 참여한 상태에서 6번째 참여·만들기 거부). 추가(2026-12-08 결정): `GRP-R10: 나가면 그 그룹의 끝나지 않은 챌린지 참여도 끝난다`(끝난 챌린지 참여·기록은 남음), `GRP-R10: 다시 들어와도 예전 참여는 돌아오지 않는다`, `GRP-R13: 내보내면 그 그룹의 끝나지 않은 챌린지 참여도 끝난다`, `GRP-R23: 1대1 방을 나가면 그 방의 끝나지 않은 챌린지 참여도 끝난다`, `CHL-R24: 나간 방 참여는 세지 않는다`, `CHL-R25: 종료일이 오늘보다 앞이면 만들기 거부`, `CHL-R25: 끝난 챌린지는 종료일을 바꿀 수 없다`, `CHL-R25: 진행 중 챌린지는 종료일을 늘릴 수 있다`, `CHL-R24: 이미 나간 방에 남은 참여 행은 세지 않는다`(보안 검토 ★, 2026-12-09: 정리 트리거를 거치지 않게 관리자 권한으로 `left_at`이 찬 멤버의 끝나지 않은 참여 행 5개를 넣고, 지금 속한 방 챌린지 참여가 성공하는지 단언), `CHL-R24: 이미 참여한 챌린지에 다시 참여해도 거부하지 않는다`(계획 결함 보완: `join_challenge`의 `on conflict do nothing`보다 BEFORE INSERT 트리거가 먼저 돌므로 셀 때 `NEW.challenge_id`를 뺀다). 앱 문구 테스트(errors.test.ts, 나가기·내보내기 확인 본문). 동시 참여 테스트는 PGlite가 연결 하나라 `pg_get_functiondef`에 `pg_advisory_xact_lock(hashtext` 사람 단위 잠금이 세기(`count`)보다 앞에 있는지 단언하고 그 이유를 주석으로 남긴다(보안 검토 ★).
- [x] **Step 3:** `npm run test:db -- challenge-participation-limit` → FAIL.
- [x] **Step 4:** 마이그레이션(트리거, 사람 단위 잠금). 트리거 규칙(보안 검토 ★): `NEW.user_id` 기준으로 세고, 끝남은 `public.current_day_key() > c.end_date`, `security definer`·`set search_path = ''`·실행 권한 회수. 세는 대상은 지금 멤버인 방(`group_members.left_at is null`)의 참여만, `NEW.challenge_id`는 빼고 센다. 같은 마이그레이션 끝에서 이미 나간 멤버(`left_at is not null`)의 끝나지 않은 참여 행을 한 번 지운다(보안 검토 ★, 2026-12-09). 나가기·내보내기 참여 정리는 `group_members.left_at`이 채워질 때 도는 트리거 하나로 하면 `leave_group`·`kick_member`·1대1 방 나가기를 모두 덮는다. 최신 정의(2026-12-09 확인): `leave_group` `20261123000401_group_admin.sql:55`(1대1 방 나가기도 같은 RPC, 따로 함수 없음, `src/features/groups/queries.ts:88`), `left_at` 채우기 :86, `kick_member` 같은 파일 :122(`left_at` :141). 마지막 멤버는 `left_at`을 채우지 않고 `delete_group_rows`(최신 `20261123000416_chat_images.sql:70`, `groups` 삭제 → `challenges`·`challenge_participants` cascade, `000004:49,82`)로 가므로(:80-81) `left_at` 트리거와 순서 충돌 없음. 탈퇴(`delete_account_data` `20261123000805_notes.sql:567`)는 멤버 행을 지우고 참여 행도 :649에서 지움. 같은 `after update of left_at` 트리거로 `group_members_close_direct_left`(`20261123000803_direct_rooms.sql:96`)가 있다(서로 다른 테이블을 써 순서 무관). 날짜 확인은 `create_challenge`(최신 `20261123000004_challenges.sql:173`)와 `update_challenge`(최신 `20261123000402_challenge_record_manage.sql:25`)를 `create or replace`로 다시 만들며 넣는다(권한·`search_path` 그대로). 앱 문구는 ADR-0040 결정 5(CHL-R24·R25, GRP-R10·R13)를 그대로 쓴다: `challenge_participation_limit`·`challenge_end_in_past`·`challenge_ended`(종료일 바꾸기 화면에서는 "끝난 챌린지는 기간을 늘릴 수 없어요"), 그룹 `leaveConfirmBody`와 내보내기 확인 본문(새로 넣음).
- [x] **Step 5:** `npm run test:db` 전체·`npm run verify -- --fast` PASS, 커밋 `feat(m8): 끝나지 않은 챌린지 참여 5개 상한(#285)`. PR `## 이슈`에 `Closes #285`.

### Task 12: 1대1 방 나만 보는 방 이름(#286)

**Depends on:** M8-T4

**Files:**
- Modify: `docs/specs/02-groups/requirements.md`(GRP-R22·GRP-R24 이름 규칙), `src/features/direct/{room-title.ts,room-title.test.ts,hooks.ts,queries.ts}`, 1대1 방 설정 화면 `app/(modals)/group-info/[id].tsx`(Task 4가 만든 파일, `roomTitle` 호출은 150줄)
- Create: `docs/design-docs/decisions/ADR-0039-direct-room-name.md`(Step 1에서 만듦, #304), `supabase/migrations/20261123000807_direct_room_names.sql`(푸시 함수를 다시 정의하지 않고 `push_outbox` BEFORE INSERT 트리거로 제목을 바꾸므로 `000901`보다 앞 번호여도 된다. 2026-12-09 구현에서 정함), `src/features/direct/room-name.ts`(입력 검사), `supabase/tests/direct-room-names.test.ts`

**Interfaces:**
- Consumes: `roomTitle`(Task 4), `messages_after_insert_push`(최신 정의는 `20261123000901_activity_mute.sql:112`(M9-T1, #302). 803 정의를 이어받고 활동 소식 분기 조건을 `not m.activity_muted and public.push_allowed(m.user_id, 'activity')`로 바꿈. 다시 정의할 때 이 조건·채팅 분기의 `not m.chat_muted`·차단 거르기·revoke를 그대로 이어받고 제목만 바꾼다), `push_allowed`(최신 `20261123000901_activity_mute.sql:50`, `'activity'` 분기 추가. Task 12는 다시 정의하지 않음). 1대1 방 푸시 제목을 정하는 곳이 더 있다: `send_note`·`submit_note_reply`(`20261123000805_notes.sql:342-344,461-475`, 제목 `coalesce(g.name, 보낸 사람 닉네임)`)와 `challenge_alarm_push`(`20261123000804_challenge_alarms.sql:210-222`, 제목 `coalesce(g.name, 상대 닉네임)`). 나에게 오는 알림 제목에 내 방 이름을 쓰려면 이 셋도 새 마이그레이션에서 다시 정의한다(공용 helper로 묶어도 됨). → 2026-12-09 구현: 네 함수를 다시 정의하지 않고 `push_outbox` BEFORE INSERT 트리거 `push_outbox_room_title`이 받는 사람(`user_id`)의 방 이름으로 제목을 바꾼다(kind `chat`·`activity`·`challenge_alarm`·`note`·`note_reply`).
- Produces: 참여자별 방 이름 칸(1~20자, 본인만 읽고 씀). `roomTitle`이 내 방 이름이 있으면 그것, 없으면 상대 닉네임을 돌려준다.

- [x] **Step 1:** 2026-12-06 사람 결정(#286)을 수락 기준(GRP-R22·R24)과 ADR로 쓴다: 1대1 방에서 각자 나만 보는 방 이름(1~20자)을 정할 수 있고, 내 목록·채팅 머리·나에게 오는 알림 제목에 쓰며, 없으면 상대 닉네임. 방 구조는 지금대로. 수락 기준을 바꾸는 PR이라 사람 확인 PR로 올린다. 이 Step이 머지되기 전에는 Step 2 이후를 시작하지 않는다.
- [x] **Step 2:** 구현 전 `plan-security` review(Task 12): 새 칸의 RLS(본인만), 푸시 제목에 남의 방 이름이 쓰이지 않는지.
  - 보안 검토(2026-12-08) ★ 반영: Step 3에 테스트 `GRP-R22: 나간 방·남의 방·일반 그룹에는 방 이름을 쓸 수 없다`, `GRP-R22: 방 이름 helper는 authenticated가 부를 수 없다`, `GRP-R22: 푸시 제목 트리거·helper·RPC는 search_path가 비어 있고 anon이 부를 수 없다`, `GRP-R22: 탈퇴하면 내 방 이름이 지워진다`를 더하고, `CHAT-R8` 테스트는 두 사람이 모두 이름을 정한 상태에서 채팅·활동 소식·챌린지 알림·쪽지·쪽지 답장(전체 쪽지의 chat 포함)마다 받는 사람 기준 제목을 단언한다. Step 4: 이름은 `group_members`가 아닌 별도 표, 쓰기는 `set_direct_room_name` RPC만, Realtime에 넣지 않음. 사람 확인에서 수락 기준이 바뀌면 다시 검토한다.
- [x] **Step 3: 실패 테스트** `GRP-R22: 1대1 방 이름은 본인만 읽고 쓴다`(상대·제3자 0행), `GRP-R22: 방 이름은 1~20자`, `CHAT-R8: 1대1 방 알림 제목은 받는 사람이 정한 방 이름, 없으면 보낸 사람 닉네임`(채팅·쪽지·쪽지 답장·챌린지 알림 푸시 각각), `room-title.test.ts`에 `GRP-R24: 내 방 이름이 있으면 그것을 보여 준다`.
- [x] **Step 4:** FAIL 확인 → 마이그레이션·앱(설정 화면 이름 바꾸기) 구현 → `npm run test:db`·`npm run verify -- --fast` PASS.
- [x] **Step 5:** 커밋 `feat(m8): 1대1 방 나만 보는 방 이름(#286)`. PR `## 이슈`에 `Closes #286`.

### Task 13: 챌린지 고치기 알림 저장 분리(#294)

**Depends on:** M8-T6

**Files:**
- Modify: `app/(modals)/challenge-edit/[id].tsx`, `src/features/challenge-alarms/AlarmEditor.tsx`·`AlarmEditor.test.tsx`(M8-T6이 만든 실제 파일 기준으로 맞춘다)
- Create: `src/features/challenge-alarms/edit-save.ts`·`edit-save.test.ts`
- Modify: `src/features/challenge-alarms/index.ts`, `src/features/challenge-alarms/strings.ts`

- [x] **Step 1:** 실패 테스트: 알림을 고치고 저장하지 않은 채 [저장]으로 닫으면 알림 변경이 경고 없이 사라지지 않는다(#294 재현).
- [x] **Step 2:** 고칠 방향(알림 절 위치·안내, 닫을 때 확인, [저장] 하나로 합치기) 중 새 화면 문구가 필요한 것은 결정 요청으로 올린다(동작·문구는 작업자가 정하지 않음).
- [x] **Step 3:** 구현, PASS, `npm run verify -- --fast`.
- [x] **Step 4:** 커밋 `fix(m8): 챌린지 고치기 알림 저장 누락 막기(#294)`, PR `## 이슈`에 `Closes #294`.

### Task 14: 호스팅 DB 반영(#299)

**Depends on:** M8-T1, M8-T2, M8-T3, M8-T5, M8-T7

- [ ] **Step 1:** [HUMAN-GATE: account] 마이그레이션 801~805(와 이후 M8 마이그레이션)를 호스팅 DB에 반영하고 `src/lib/database.types.ts`를 다시 생성한다. #257(701~704)·M9 901과 묶어 한 번에 `npx supabase db push`한다(M9 901이 802에 기댐). 앱을 내보내기 전에 해야 한다.

## 보안 검토

| 위험 | 공격 시나리오 | 대응 | 위치 | 검증 테스트 |
|---|---|---|---|---|
| 계정 삭제 함수를 다시 만들 때 실행 권한이 풀림 | 로그인한 사용자가 `delete_account_data(<남의 uid>)`를 직접 불러 다른 사람 데이터를 지운다 | 기존: `create or replace`로 security definer·`search_path ''`·revoke(authenticated·anon 회수, service_role만)를 그대로 둔다 | Task 1 Step 3, `supabase/migrations/20261123000801_remove_care_nudge.sql` | `SOC-R13: authenticated 호출 거부` |
| 계정 삭제가 지운 표를 찾다가 중간에 실패해 개인정보가 남음 | plpgsql 본문은 `drop ... cascade`로 따라 바뀌지 않아 `care_reminders`·`nudges` delete 줄에서 실행 중 오류가 나고 탈퇴자 데이터가 남는다 | 기존: `delete_account_data`에서 챙겨주기·찌르기 줄을 빼고 다시 만들고 끝까지 실행되는지 확인한다 | Task 1 Step 1·3 | `ADR-0033: 계정 삭제는 챙겨주기 없이도 끝까지 된다` |
| cron 등록 함수를 다시 만들 때 실행 권한이 풀림 | 로그인한 사용자가 `register_cron_jobs()`를 불러 예약 작업을 다시 등록한다 | 기존: `create or replace`, revoke 그대로 | Task 1 Step 3 | `AUTH-R10: authenticated는 register_cron_jobs 실행 권한 없음` |
| `drop ... cascade`가 다른 표의 정책까지 지워 RLS가 바뀜 | 공용 함수를 지울 때 그 함수를 쓰던 정책이 같이 사라져 접근 범위가 바뀐다 | 기존: 지우기 전에 `grep`으로 확인(지울 함수를 쓰는 다른 정책·뷰 없음, 지울 표의 정책만 함께 사라짐) | Task 1 Step 3 | `ADR-0033: care_reminders·care_stops·nudges 표가 없다` |
| 지운 기능의 푸시가 남아 나감 | 이전에 쌓인 `nudge`·`care_*` outbox 행이 발송된다 | 기존: kind check를 다시 걸기 전에 그 행을 지우고 check로 거부한다 | Task 1 Step 3 | `ADR-0033: push_outbox kind는 nudge·care_*를 거부한다` |
| 차단 거르기가 빠짐 | (해당 없음) 차단 거르기는 `send_nudge`·`care_blocked` 안에만 있고 채팅·활동 소식 거르기는 그대로 남는다 | 기존: 두 함수만 지우고 찌르기 차단 단언만 뺀다 | Task 1 Step 3 | `ADR-0033: care_tick·send_nudge 함수가 없다` |
| 남의 알림 설정을 바꿈 | 로그인한 사용자가 다른 사람 행을 update하거나 RPC에 남의 id를 넘겨 그 사람의 채팅·쪽지 알림을 끈다 | 기존: `set_notify_settings`는 `auth.uid()` 행만 바꾸고, `profiles` 칼럼 update 권한은 nickname·avatar_url·large_text·last_seen_at 넷뿐이다(`20261123000002_profiles.sql:49`) | Task 2 Step 1·3, `supabase/migrations/20261123000802_notify_settings.sql` | `SOC-R15: 본인만 자기 설정을 바꾼다` |
| 남의 알림 설정을 읽음 | 같은 그룹 멤버가 `profiles`나 `public_profiles`에서 `notify_chat`을 읽어 누가 채팅 알림을 껐는지 안다 | ★ `profiles_select`는 본인 행만, `public_profiles`에는 칼럼을 더하지 않고 이 경계를 테스트로 단언한다 | Task 2 Step 1 | `SOC-R15: 다른 사람의 알림 설정은 읽을 수 없다` |
| `push_allowed`로 남의 설정을 알아냄 | 사용자가 `push_allowed(<남의 uid>, 'chat')`를 직접 불러 그 사람의 설정을 알아낸다 | ★ security definer, `revoke execute ... from public, anon, authenticated`, 테스트에서 anon도 거부 확인 | Task 2 Step 1·3 | `SOC-R15: push_allowed는 authenticated가 직접 부를 수 없다` |
| 채팅 푸시 함수를 다시 만들 때 차단 거르기가 빠짐 | 옛 정의(`000103`·`000108`·`000413`)를 바탕으로 `messages_after_insert_push`를 고치면 `has_blocked`·사진 본문 처리가 사라져 차단한 사람에게 채팅 푸시가 간다 | ★ 바탕 정의를 `20261123000416_chat_images.sql:89-144`로 못박고 `push_allowed` 조건 한 줄만 더한다. security definer·`search_path ''`·revoke 유지 | Task 2 Files·Step 3·4 | `SOC-R6: 받는 사람이 보낸 사람을 차단했으면 chat·activity push_outbox 행을 만들지 않음` |
| 설정 RPC를 로그인 없이 부름 | anon이 `set_notify_settings`를 부른다 | 기존: anon 실행 회수, 함수 안에서 uid가 null이면 `not_authenticated` | Task 2 Step 3 | `SOC-R15: 본인만 자기 설정을 바꾼다` |
| 지금 같은 그룹에 없는 사람과 1대1 방이 생김 | 함께 있던 그룹을 나간 B에게 A가 `ensure_direct_room(B)`로 방을 만든다(`shares_group_with`는 나간 멤버도 참) | ★ 두 사람 모두 `left_at is null`이고 `kind = 'group'`인 그룹이 있는지로 직접 본다 | Task 3 Step 1·3, `supabase/migrations/20261123000803_direct_rooms.sql` | `GRP-R21: 함께 있던 그룹을 나간 사람과는 새로 만들지 않는다` |
| `direct_rooms`로 누가 누구와 1대1 방을 가졌는지 드러남 | 로그인한 사용자가 `direct_rooms`를 select해 남의 1대1 상대를 안다 | ★ RLS on, select는 `is_group_member(group_id)`만, 쓰기 정책·grant 없음 | Task 3 Step 3 | `GRP-R3: direct_rooms는 두 사람 밖에서 0행` |
| 두 사람 사이에 열린 방이 두 개 생김 | A→B·B→A 동시 호출이나 순서를 바꾼 저장으로 유일 인덱스를 피한다 | 기존: 부분 유일 인덱스 / ★ `check (user_low < user_high)`, 두 사람 단위 advisory lock 뒤 찾고 만듦 | Task 3 Step 3 | `GRP-R21: 두 사람 사이에 열린 방은 하나` |
| 1대1 방에서 방장 권한을 씀 | 한쪽이 owner가 되어 상대를 내보내거나 이름 바꾸기·삭제·위임을 한다 | ★ `lock_group_as_owner`에 `kind = 'group'` 조건(unban·list_group_bans도 함께 막힘), 두 사람 모두 `member`로 넣어 승계도 없음 | Task 3 Step 3, `supabase/migrations/20261123000401_group_admin.sql:8-33` | `GRP-R22: 1대1 방은 이름 바꾸기·내보내기·위임·삭제가 거부된다` |
| 1대1 방에 세 번째 사람이 들어옴 | 1대1 방 id로 초대 코드를 만들어 다른 사람을 들인다 | 기존(계획): `create_invite`·`accept_invite`에 `kind = 'group'` 조건, 멤버 수 2 제한 트리거 | Task 3 Step 3 | `GRP-R22: 1대1 방에는 초대 코드를 만들 수 없고 세 번째 사람이 들어올 수 없다` |
| 상한을 지우며 `accept_invite`를 다시 만들 때 다른 검사가 빠짐 | 옛 정의(`000003`) 바탕이면 `banned_from_group` 재확인이 빠져 내보낸 사람이 다시 들어온다 | ★ 바탕을 `20261123000401_group_admin.sql:248-312`로 못박고 상한 줄과 그 잠금만 뺀다 | Task 3 Step 3 | `GRP-R20: kick한 사람이 만료 전 초대로 accept_invite는 banned_from_group` |
| 메시지 insert 정책을 다시 쓸 때 사진 경로 검사가 빠짐 | 옛 정의(`000102`) 바탕이면 사진 경로 검사가 빠져 다른 그룹 경로를 가리키는 사진 메시지를 넣는다 | ★ 바탕을 `20261123000416_chat_images.sql:50-62`로 못박고 닫힌 1대1 방 조건만 더한다 | Task 3 Step 3 | `CHAT-R5: 다른 그룹 경로·다른 id의 image_path 거부` |
| 1대1 방이 있는 사용자의 계정 삭제가 중간에 실패함 | `direct_rooms`의 사용자 참조에 삭제 동작이 없으면 `delete_account_data`의 프로필 삭제가 FK 위반으로 실패해 데이터가 남는다 | ★ 사용자 참조는 `on delete set null`(방 행은 닫힌 채 남음) | Task 3 Step 1·3 | `SOC-R13: 1대1 방이 있는 사용자도 계정 삭제가 끝까지 된다` |
| 1대1 방 내용이 두 사람 밖으로 샘 | 같은 그룹의 제3자가 1대1 방 id로 메시지를 조회한다 | 기존: 1대1 방도 그룹이라 `is_group_member` RLS를 그대로 쓴다 | Task 3 Step 1 | `GRP-R3: 1대1 방 메시지는 두 사람 밖에서 0행` |
| 차단 관계에서 1대1 방을 만듦 | 차단당한 사람이 차단한 사람에게 1대1 방을 연다 | 기존: 어느 쪽이 차단했든 만들지 않음(거절 이유를 어떻게 돌려줄지는 결정 요청 M8-1대1 방 차단 사실 노출) | Task 3 Step 1·3 | `GRP-R21: 차단 관계면 만들지 않는다` |
| 다른 그룹 사용자가 알림 설정을 읽음 | 다른 그룹 사용자가 `challenge_alarms`를 select해 남의 챌린지 일정을 안다 | 기존: RLS on, select는 같은 그룹 멤버만 | Task 5 Step 1·3, `supabase/migrations/20261123000804_challenge_alarms.sql` | `SEC: 다른 그룹 사용자는 challenge_alarms 0행` |
| 권한 없는 멤버가 알림을 바꿈 | 만든 사람도 owner도 아닌 멤버가 `set_challenge_alarms`로 알림을 지우거나 새벽 시각으로 바꾼다 | 기존: 만든 사람·그룹 owner만 | Task 5 Step 1·3 | `CHL-R23: 만든 사람·owner가 아니면 set_challenge_alarms 거부` |
| 그룹을 나간 만든 사람이 알림을 바꿈 | 나가거나 내보내진 만든 사람이 `created_by`만으로 통과해 알림을 바꾸고 그 그룹 채팅에 안내 메시지를 넣는다 | ★ 권한은 `can_manage_challenge`와 같은 조건(현재 멤버이면서 만든 사람이거나 owner) | Task 5 Step 1·3 | `CHL-R23: 그룹을 나간 만든 사람은 set_challenge_alarms 거부` |
| 알림·회차 표를 직접 써서 규칙을 우회함 | 멤버가 `challenge_alarms`에 직접 insert해 권한·3개 상한을 건너뛰거나 자기 run의 `sent_count`·`next_at`을 바꾼다 | 기존: 쓰기는 RPC로만 / ★ 두 표 모두 쓰기 정책 없음, 직접 쓰기 거부를 테스트로 단언 | Task 5 Step 1·3 | `SEC: challenge_alarms·challenge_alarm_runs 직접 insert/update/delete 거부` |
| 남의 회차를 무시함 | 다른 사람의 `run_id`로 `dismiss_challenge_alarm`을 불러 그 사람의 다시 알림을 끈다 | 기존: 본인 run만 처리 | Task 5 Step 1·3 | `CHL-R21: 남의 run은 dismiss 못함` |
| 남의 회차를 읽음 | 멤버가 `challenge_alarm_runs`를 select해 누가 무시했고 누가 기록하지 않았는지 본다 | 기존: 본인 행만 select / ★ 같은 그룹 다른 사용자에게 0행인지 단언 | Task 5 Step 1 | `SEC: 같은 그룹 다른 사용자는 challenge_alarm_runs 0행` |
| tick을 사용자가 직접 부름 | 로그인한 사용자가 `challenge_alarm_tick()`을 반복해 불러 푸시를 넣거나 회차를 앞당긴다 | 기존: security definer, `search_path ''`, authenticated·anon 실행 회수 | Task 5 Step 1·3 | `SEC: challenge_alarm_tick은 authenticated가 부를 수 없다` |
| 나간·내보내진 사람에게 알림이 계속 감 | 나가기·내보내기는 참여 행을 지우지 않아 내보낸 사람이 매일 그 그룹 챌린지 제목이 담긴 푸시를 받는다 | ★ 첫 알림·다시 알림 대상에 `group_members.left_at is null`, 다시 알림 때 다시 확인 | Task 5 Step 1·3 | `CHL-R20: 그룹을 나간(내보내진) 참여자에게는 보내지 않는다` |
| 남의 내 제목이 새어 나감 | tick이나 안내 메시지가 받는 사람 기준이 아닌 `custom_title`을 쓰면 다른 참여자의 내 제목이 푸시나 채팅에 드러난다 | 기존: 제목은 받는 사람의 내 제목 우선(`receiver_title`) / ★ 안내 메시지는 기본 제목만, 두 경계 단언 | Task 5 Step 1·3 | `CHL-R20: 내 제목이 없는 참여자는 기본 제목을 받는다`, `CHL-R23: 안내 메시지는 기본 제목을 쓴다(바꾼 사람의 내 제목이 아님)` |
| 챌린지 알림을 끈 사람에게 보냄 | 내 설정에서 챌린지 알림을 껐는데 푸시가 간다 | 기존: `push_allowed(user, 'challenge_alarm')`로 거름 | Task 5 Step 1·3 | `CHL-R20: 오늘 기록한 사람·기록 제한 다 채운 사람·notify_challenge 끈 사람·시작 전/끝난 챌린지는 보내지 않는다` |
| 알림 폭주(남용) | 만든 사람이 알림을 많이 두거나 간격을 좁혀 참여자에게 푸시를 쏟아낸다 | 기존: 챌린지당 3개, 간격 10·20·30·60분, 1~3번을 DB check·트리거로 강제 | Task 5 Step 1·3 | `CHL-R19: 알림 4개째는 거부`, `CHL-R19: 간격 15분·횟수 4·한쪽만 null 거부` |
| 같은 회차 푸시가 두 번 나감 | cron이 겹치거나 늦게 돌아 같은 알림이 두 번 간다 | 기존: unique `(alarm_id, user_id, day_key)`, `on conflict do nothing`, `for update skip locked` | Task 5 Step 1·3 | `CHL-R20: tick을 같은 시각에 두 번 불러도 푸시는 1건` |
| 탈퇴나 그룹 삭제가 FK 때문에 중간에 실패함 | 알림·회차 참조에 삭제 동작이 없으면 `delete_account_data`가 FK 위반으로 실패해 데이터가 남는다 | ★ `user_id`·`alarm_id`·`challenge_id` 참조는 `on delete cascade` | Task 5 Step 1·3 | `SOC-R13: 챌린지 알림 회차가 있는 사용자도 계정 삭제가 끝까지 된다` |
| 일부 쪽지 답장이 1대1 방 밖으로 샘 | 같은 그룹의 제3자가 A→B 일부 쪽지의 쪽지·답장 행, 메시지, 영상을 읽는다 | 기존: 쪽지는 1대1 방(`room_id`)에 두고 RLS는 그 방 멤버만 / ★ 답장 영상 경로의 첫 폴더를 `note.room_id`로 정해 `records_objects_select`가 그대로 두 사람만 허용하게 한다 | Task 7 Step 1·3, `supabase/migrations/20261123000805_notes.sql` | `NOTE-R11: 일부 쪽지 답장은 같은 그룹 제3자에게 0행, Storage도 거부` |
| 답장 영상 올리기 규칙을 느슨하게 만듦 | 답장 경로를 받으려고 `records_object_path_ok`를 느슨하게 고치면 멤버가 그 방에 아무 파일이나 올린다 | ★ 답장 전용 경로 규칙(`{room_id}/notes/{note_id}/{uid}-{client_id}.mp4`)을 따로 두고, 그 쪽지의 받는 사람 본인·방 현재 멤버·답장 전일 때만 올리기 허용 | Task 7 Interfaces·Step 3 | `NOTE-R11: 일부 쪽지 답장은 같은 그룹 제3자에게 0행, Storage도 거부` |
| `p_video_path`로 남의 파일을 가리킴 | B가 답장 `video_path`에 다른 멤버의 기록 영상 경로를 넣어 자기 답장처럼 보이고, 탈퇴·1년 정리 때 그 경로가 지워진다 | ★ `submit_note_reply`는 경로가 정확히 `{room_id}/notes/{note_id}/{auth.uid()}-{p_client_id}.mp4`일 때만 받는다 | Task 7 Produces·Step 3 | `NOTE-R5: 영상 경로가 규칙과 다르면 거부, 받는 사람이 아니면 거부` |
| 저장된 답장 영상을 바꿔 끼움 | 답장을 올린 뒤 같은 경로에 다른 영상(갤러리 영상 포함)을 덮어써 원칙 3을 우회한다 | ★ 답장 경로 update는 답장 행이 저장되기 전(재시도)만 허용 | Task 7 Step 1·3 | `NOTE-R6: 저장된 답장 영상 파일은 덮어쓸 수 없다` |
| 방 밖 사람이 쪽지를 보냄 | 다른 그룹 사용자가 `send_note(<남의 그룹 id>, …)`로 그 그룹 멤버에게 푸시를 보내고 메시지를 넣는다 | 기존: 보낸 사람은 현재 멤버 / ★ 테스트로 푸시 0행까지 단언 | Task 7 Step 1 | `NOTE-R1: 방 멤버가 아닌 사람이 보낸 쪽지는 거부되고 push_outbox 행이 없다` |
| 쪽지 메시지를 직접 만들어 냄 | 멤버가 `messages`에 `type = 'note'`·`'note_reply'`를 직접 넣거나 text 메시지에 남의 `note_id`를 붙인다 | 기존: insert 정책은 text·image만, 열 권한에 `note_id` 없음 / ★ 테스트로 단언 | Task 7 Step 1·3 | `SEC: 사용자는 note·note_reply 메시지와 note_id를 직접 넣을 수 없다` |
| 표·RPC를 직접 써서 규칙을 우회함 | `notes`·`note_recipients`에 직접 쓰거나 anon이 RPC를 부른다 | 기존: 쓰기는 RPC만(security definer, `search_path ''`, anon 회수) | Task 7 Step 1·3 | `SEC: notes·note_recipients 직접 insert/update 거부, RPC는 anon 거부` |
| 남의 쪽지에 답장 | 받는 사람이 아닌 멤버가 답장을 올린다 | 기존: 받는 사람 본인만 | Task 7 Produces | `NOTE-R5: 영상 경로가 규칙과 다르면 거부, 받는 사람이 아니면 거부` |
| 기한·한 번 규칙 우회 | 같은 `client_id`로 두 번 남기거나 기한 뒤에 답한다 | 기존: 유일 제약, `captured_at <= expires_at`, `app_now() <= captured_at + 24h` | Task 7 Step 1·3 | `NOTE-R6: 두 번째 답장 거부`, `NOTE-R5: 같은 client_id 답장은 한 번만`, `NOTE-R7: 기한 뒤에 찍은 답장은 거부`, `NOTE-R7: 찍은 지 24시간 넘어 올린 답장은 거부` |
| 나간 사람·차단 관계의 답장 | 나간 사람이 답하거나 차단 관계에서 답장이 간다 | 기존: 방 멤버·차단 확인 | Task 7 Step 1 | `NOTE-R7: 나간 사람·차단 관계 답장 거부` |
| 차단한 사람에게 쪽지·푸시가 감 | B가 A를 차단했는데도 A의 쪽지 푸시가 B에게 간다 | 기존: 차단한 받는 사람에게는 쪽지 푸시를 만들지 않음(결정 C로 쪽지는 만들고 접어 보임) / ★ B의 `push_outbox` 0행(종류 상관없이) 단언 | Task 7 Step 1 | `NOTE-R12: 받는 사람이 보낸 사람을 차단해도 쪽지는 만들어지고 접혀 보이며 그 사람에게 푸시가 없다` |
| 일부 쪽지의 1대1 방 만들기 오류로 차단이 드러남 | `ensure_direct_room`이 차단 때문에 오류를 내면 보낸 사람이 차단을 알아챈다 | ★ 차단 확인을 `ensure_direct_room`보다 먼저 하고 오류 없이 `sent`에 넣는다 | Task 7 Produces·Step 3 | `NOTE-R12: 1대1 방이 없는데 받는 사람이 차단했으면 일부 쪽지는 만들지 않고 결과는 sent` |
| 쪽지 알림을 끈 사람에게 푸시 | 쪽지 알림을 껐는데 쪽지·답장 푸시가 간다 | 기존: `push_allowed(user,'note'/'note_reply')` | Task 7 Produces | `NOTE-R4: notify_note 끈 받는 사람은 push 없음, chat_muted여도 push 있음` |
| 채팅 푸시에서 차단 거르기가 빠짐 | 전체 쪽지 답장의 채팅 푸시를 만들며 `has_blocked`·`push_allowed`가 빠진다 | 기존: 채팅 푸시 규칙과 같은 조건(현재 멤버, 채팅 알림 끄기, 차단, 채팅 알림 설정) | Task 7 Step 3 | `NOTE-R8: 답장하면 보낸 사람에게 note_reply push 1건, 전체 쪽지면 나머지 멤버에게 chat push, 보낸 사람은 chat push 없음` |
| 쪽지 폭주(남용) | 한 사람에게 쪽지 푸시를 계속 보낸다 | 기존: 답 기다리는 것 1개, 하루(`day_key`) 10개를 DB에서 강제 | Task 7 Step 1·3 | `NOTE-R9: 답 안 한 쪽지가 있으면 그 사람은 skipped pending`, `NOTE-R9: 하루 11번째는 skipped daily_limit` |
| 탈퇴 뒤 답장 영상 파일이 남음 | 보낸 사람이 탈퇴해 쪽지가 cascade로 지워지면 거기 달린 다른 사람의 답장 영상이 정리에서 빠져 남는다 | ★ 보낸 쪽지를 지울 때 거기 달린 모든 답장 영상 경로도 `storage_deletions`에 넣는다 | Task 7 Step 1·3 | `SOC-R13: 탈퇴하면 보낸 쪽지와 찍은 답장 영상이 지워진다` |
| 탈퇴 함수를 다시 만들며 실행 권한이 풀림 | 로그인한 사용자가 `delete_account_data(<남의 uid>)`를 부른다 | 기존: revoke 유지(service_role만) | Task 7 Step 3 | `SOC-R13: authenticated 호출 거부` |
| 1년 보관 위반 | 답장 영상이 1년 뒤에도 남는다 | 기존: `expire_record_media`가 답장 영상도 정리 | Task 7 Step 1·3 | `NOTE-R10: 1년 지난 답장 영상은 정리 작업이 지우고 만료 알림 수에는 세지 않는다` |
| 방 삭제 때 실패하거나 파일이 남음 | `notes.room_id`에 삭제 동작이 없으면 마지막 멤버의 탈퇴(`delete_group_rows`)가 FK 위반으로 실패한다 | ★ `notes.room_id`·`note_recipients.note_id`는 `on delete cascade`, 답장 파일은 `records` 버킷 `{room_id}/` 아래라 prefix 삭제에 포함 | Task 7 Produces·Step 3 | `SOC-R13: 쪽지가 있는 방의 마지막 멤버도 계정 삭제가 끝까지 되고 답장 영상 prefix가 정리 예약된다` |
| (M8-T4) 1대1 방을 열 수 없을 때 나를 차단한 사실이 드러남 | B가 A를 차단한 상태에서 A가 첫 메시지를 보낼 때 문구가 "같은 그룹에 없음"과 다르면 A가 차단을 알게 된다 | 기존: DB가 상대 차단을 `direct_not_shared_group`으로 돌려줌. 앱은 `direct_not_shared_group`·`direct_blocked` 둘 다 중립 문구 하나(Step 6, #284) | Task 4 Step 6, `src/features/direct/errors.ts` | `SOC-R12: 1대1 방을 열 수 없을 때 차단·같은 그룹 아님 모두 같은 문구` |
| (M8-T4) 열어 보기만 해도 방이 생김 | "1대1 채팅"만 눌러도 `ensure_direct_room`이 불려 상대 목록에 원하지 않는 방이 생긴다 | 기존: 열 때는 `find_direct_room`만, `ensure`는 첫 보내기 때만 | Task 4 Step 1·3, `src/features/direct/OpenDirectButton.tsx` | `GRP-R21: 방이 없으면 빈 방 화면으로 가고 첫 보내기 전까지 ensure를 부르지 않는다` |
| (M8-T4) 1대1 방에서 방장 기능·초대를 씀 | 설정 화면에 남은 이름 바꾸기·내보내기·초대 버튼을 쓴다 | 기존: 앱은 채팅 알림 끄기와 나가기만 보여 주고, DB가 `direct_not_allowed`로 거부(Task 3) | Task 4 Step 3, Task 3 마이그레이션 | `GRP-R22: 1대1 방은 이름 바꾸기·내보내기·위임·삭제가 거부된다` |
| (M8-T4) 닫힌 1대1 방에 계속 보냄 | 상대가 나간 뒤 남은 사람이 보낸다 | 기존: DB 메시지 insert 정책이 거부(42501), 앱은 실패로 다룸 | Task 3 마이그레이션, Task 4 보내기 경로 | `GRP-R23: 한 사람이 나가면 closed_at이 차고 남은 사람은 읽기만 된다` |
| (M8-T4) 1대1 방에 상대의 "알림 꺼짐"이 표시됨 | 목록·채팅 머리가 방의 `group_members`를 내 행으로 거르지 않으면 상대가 알림을 끈 사실이 내 화면에 뜬다 | ★ "알림 꺼짐"은 내 멤버 행(`user_id = 나`)의 `chat_muted`만 읽는다(`fetchChatMuted`와 같은 거르기). DB 칼럼 노출은 후속 #288 | Task 4 Step 1·3 | `CHAT-R17: 상대만 채팅 알림을 끈 1대1 방에는 "알림 꺼짐"이 보이지 않는다` |
| (M8-T6) 권한 없는 멤버가 수정 화면에서 알림을 바꿈 | 만든 사람도 owner도 아닌 멤버나 나간 만든 사람이 화면을 우회해 `set_challenge_alarms`를 직접 부른다 | 기존: 수정 화면을 만든 사람·owner에게만 보이게 하는 것은 편의용이고 판정은 DB RPC(현재 멤버이면서 만든 사람이거나 owner, Task 5) | Task 6 Step 3, `supabase/migrations/20261123000804_challenge_alarms.sql:244` | `CHL-R23: 만든 사람·owner가 아니면 set_challenge_alarms 거부`, `CHL-R23: 그룹을 나간 만든 사람은 set_challenge_alarms 거부` |
| (M8-T6) 무시 대기열이 다른 사람 회차를 멈춤 | 로그아웃 뒤 다른 계정으로 로그인하면 대기열에 남은 이전 계정의 `runId`나 조작한 `runId`가 새 세션으로 전송된다 | 기존: `dismiss_challenge_alarm`은 `user_id = auth.uid()`이고 멈추지 않은 회차만 바꾸며, 그 밖에는 아무것도 하지 않고 성공으로 끝낸다(대기열이 계속 다시 보내지 않음) | Task 6 `dismiss-queue.ts`, 같은 마이그레이션 `:379-394` | `CHL-R21: 남의 run은 dismiss 못함`, `CHL-R22: 무시 응답은 dismiss를 부르고 실패하면 대기열에 남겨 다음 실행 때 보낸다` |
| (M8-T6) 알림 편집 값으로 규칙을 우회함 | 앱 검증(zod)을 건너뛰고 4개째 알림이나 15분 간격을 RPC로 바로 보낸다 | 기존: `alarmSchema`는 편의용이고 개수·요일·간격·횟수는 DB check·트리거가 판정한다(Task 5) | Task 6 `schema.ts`, Task 5 | `CHL-R19: 알림 4개째는 거부`, `CHL-R19: 간격 15분·횟수 4·한쪽만 null 거부` |
| (M8-T6) 알림 버튼 [기록하기]로 기록 규칙을 우회함 | 푸시 data의 `challengeId`로 참여하지 않은 챌린지의 촬영 화면을 열어 기록을 넣는다 | 기존: 기록 insert는 DB RLS·트리거(참여자, 기록 제한, 하루 30개)가 판정하고, 경로는 `pushDataSchema`의 uuid 검증(`src/lib/push/payload.ts`)에 `challenge_alarm` 변형을 더해 만든다 | Task 6 `notification.ts`, `src/lib/push/payload.ts`·`route.ts` | `CHL-R22: [기록하기]는 지금 기록할 수 있으면 촬영 화면, 아니면 챌린지 탭` |
| (M8-T11) 참여하기로 상한을 넘김 | 6번째 챌린지에 `join_challenge`를 바로 불러 참여한다 | 기존: 참여 행 insert 트리거가 판정(앱 검증은 편의용) | Task 11 Step 4, `supabase/migrations/20261123000806_challenge_participation_limit.sql` | `CHL-R24: 끝나지 않은 챌린지 5개에 참여 중이면 6번째 참여는 거부` |
| (M8-T11) 만들기로 상한을 넘김 | `create_challenge`가 만든 사람을 참여 행으로 넣는 길로 6번째가 된다 | 기존: 같은 트리거가 만들기도 막고, 거부되면 챌린지·항목·안내 메시지가 함께 되돌려진다 | Task 11 Step 4 | `CHL-R24: 끝나지 않은 챌린지 5개에 참여 중이면 새 챌린지 만들기도 거부` |
| (M8-T11) 동시 요청으로 상한을 넘김 | 참여 요청 여러 개를 한꺼번에 보내 세기와 넣기 사이 틈으로 6개 이상이 된다 | ★ 사람 단위 잠금 `pg_advisory_xact_lock(hashtext(...user_id...))`을 세기보다 앞에 둔다. PGlite는 연결 하나라 함수 정의 검사로 단언한다(`records.test.ts`와 같은 방식) | Task 11 Step 2·4 | `CHL-R24: 동시에 참여해도 5개를 넘지 않는다` |
| (M8-T11) 시작 전 챌린지를 세지 않아 상한이 비어 버림 | 세는 조건을 "시작일 ≤ 오늘"로 만들면 시작일이 미래인 챌린지에 얼마든지 참여·만들기를 한다 | ★ 끝남은 서버 `public.current_day_key() > c.end_date`로만 정하고(`leave_challenge`와 같은 기준) 시작 전 챌린지도 센다 | Task 11 Step 2·4 | `CHL-R24: 시작 전 챌린지도 센다` |
| (M8-T11) 세는 대상을 잘못 고름 | 트리거가 `auth.uid()`로 세면 다른 경로로 들어온 참여 행을 세지 않는다 | ★ 트리거는 `NEW.user_id`로 세고 `security definer`·`set search_path = ''`·실행 권한 회수(`challenge_fields_limit`과 같은 방식) | Task 11 Step 4 | `CHL-R24: 여러 방 참여를 합쳐 센다` |
| (M8-T11) 나간 방 참여로 남의 한도를 막음 | 방장이 끝나는 날을 멀리 늘린 챌린지 5개에 참여한 사람을 내보내, 화면에서 취소할 수 없는 참여로 그 사람의 새 참여를 오래 막는다 | ★ 나가기·내보내기(1대1 방 포함) 때 그 방의 끝나지 않은 참여 행을 지운다(2026-12-08 결정, GRP-R10·R13·R23) | Task 11 Step 2·4 | `GRP-R13: 내보내면 그 그룹의 끝나지 않은 챌린지 참여도 끝난다` |
| (M8-T11) 끝난 챌린지를 되살려 상한을 피함 | 지난 종료일로 챌린지를 만든 뒤(끝난 것이라 세지 않음) 종료일만 늘려 진행 중 챌린지를 5개보다 많이 갖는다 | ★ 지난 종료일로 만들기(`challenge_end_in_past`)와 끝난 챌린지 종료일 바꾸기(`challenge_ended`)를 DB가 거부(2026-12-08 결정, CHL-R25) | Task 11 Step 2·4 | `CHL-R25: 끝난 챌린지는 종료일을 바꿀 수 없다` |
| (M8-T11) 이 마이그레이션 전에 나간 방의 참여 행이 남아 한도를 막음 | 호스팅 DB에서 이번 변경 전에 내보내진 사람은 정리 트리거를 거치지 않아 끝나지 않은 참여 행이 남고, 화면에서 취소할 수도 없어 새 참여가 막힌다 | ★ 트리거는 지금 멤버(`left_at is null`)인 방의 참여만 세고, 같은 마이그레이션에서 이미 나간 멤버의 끝나지 않은 참여 행을 한 번 지운다 | Task 11 Step 2·4, `supabase/migrations/20261123000806_challenge_participation_limit.sql` | `CHL-R24: 이미 나간 방에 남은 참여 행은 세지 않는다` |
| (M8-T12) 상대가 내 방 이름을 읽음 | 이름 칸을 `group_members`에 두면 같은 그룹 멤버 select 정책(`20261123000003_groups.sql:429`)으로 상대가 내 애칭을 읽는다 | ★ `group_members`가 아닌 새 표(예: `direct_room_names(group_id, user_id, name)`)에 두고 RLS on, select는 `user_id = (select auth.uid())`만 | Task 12 Step 4, `supabase/migrations/20261123000807_direct_room_names.sql` | `GRP-R22: 1대1 방 이름은 본인만 읽고 쓴다` |
| (M8-T12) 남의 방, 나간 방, 일반 그룹에 이름을 씀 | 다른 사람 `user_id`나 닫힌 1대1 방·일반 그룹 id로 써서 행을 남긴다 | ★ 표에 insert·update·delete 정책을 두지 않고 `set_direct_room_name` RPC만: 본인, `groups.kind = 'direct'`, `left_at is null`, 열린 방 확인 | Task 12 Step 4 | `GRP-R22: 나간 방·남의 방·일반 그룹에는 방 이름을 쓸 수 없다` |
| (M8-T12) 길이 제한을 앱에서만 강제함 | RPC를 직접 불러 1000자나 공백만 있는 이름을 넣어 푸시 제목에 쓰인다 | ★ DB check `char_length(btrim(name)) between 1 and 20`, RPC가 trim해 저장하고 빈 값이면 행을 지움(`custom_title`과 같은 방식) | Task 12 Step 3·4 | `GRP-R22: 방 이름은 1~20자(앞뒤 공백 제외), 지우면 행이 없어진다` |
| (M8-T12) 푸시 제목에 상대가 정한 이름이 들어감 | 보낸 사람 기준으로 조인하면 상대가 정한 애칭이 내 푸시 제목에 뜬다 | ★ 받는 사람 기준 조인: `messages_after_insert_push`(chat·activity), `challenge_alarm_push`, `send_note`, `submit_note_reply`(note_reply와 전체 쪽지의 chat 푸시). 일반 그룹은 `g.name` 그대로 | Task 12 Step 4 | `CHAT-R8: 1대1 방 알림 제목은 받는 사람이 정한 방 이름, 없으면 보낸 사람 닉네임` |
| (M8-T12) 제목 helper가 RPC로 열림 | security definer helper를 authenticated가 상대 id로 불러 상대의 방 이름을 읽는다 | ★ helper에 `search_path = ''`, `revoke execute ... from public, anon, authenticated` | Task 12 Step 4 | `GRP-R22: 방 이름 helper는 authenticated가 부를 수 없다` |
| (M8-T12) 다시 정의할 때 search_path·권한이 빠짐 | `create or replace`로 다시 만들며 `search_path`가 빠지거나 anon 실행이 열린다 | ★ 다시 정의하는 네 함수에 원래 `revoke`·`grant` 줄을 그대로 다시 적음(`send_note`·`submit_note_reply`는 authenticated만, 트리거·`challenge_alarm_push`는 회수). 2026-12-09 구현: 네 함수는 다시 정의하지 않음(트리거 방식), 새 트리거 함수·helper는 `search_path = ''`·전부 회수 | Task 12 Step 4 | `GRP-R22: 푸시 제목 트리거·helper·RPC는 search_path가 비어 있고 anon이 부를 수 없다` |
| (M8-T12) Realtime으로 방 이름이 새어 나감 | 상대가 새 표 변경 이벤트를 구독해 받는다 | 기존: `push_outbox_deny_all` / ★ 새 표를 `supabase_realtime`에 넣지 않음(앱은 저장 뒤 쿼리 무효화) | Task 12 Step 4 | `GRP-R22: 방 이름 표는 Realtime에 들어 있지 않다` |
| (M8-T12) 탈퇴 뒤 이름이 남음 | 탈퇴한 사람의 애칭 행이 DB에 남는다(SECURITY 개인 데이터 삭제) | ★ `user_id`는 `profiles(id) on delete cascade`, `group_id`는 `groups(id) on delete cascade` | Task 12 Step 4 | `GRP-R22: 탈퇴하면 내 방 이름이 지워진다` |
| (M8-T13) 권한 없는 사람이 고치기 화면을 거치지 않고 알림을 바꿈 | 만든 사람도 방장도 아닌 멤버, 또는 그룹을 나간 만든 사람이 `set_challenge_alarms`를 직접 부른다 | 기존: 화면 노출은 편의이고 RPC가 현재 멤버이면서 만든 사람이거나 owner인지 판정한다 | Task 13, `supabase/migrations/20261123000804_challenge_alarms.sql:244` | `CHL-R23: 만든 사람·owner가 아니면 set_challenge_alarms 거부` |
| (M8-T13) 저장 흐름을 바꾸며 앱 검증이 빠져 규칙을 우회함 | 4개째 알림이나 15분 간격을 RPC로 바로 보낸다 | 기존: 개수·요일·간격·횟수는 DB check와 트리거가 판정한다(`mutations.ts`의 `alarmSchema.parse`는 편의용) | Task 13, Task 5 | `CHL-R19: 알림 4개째는 거부` |

| (M8-T8) 차단한 사람의 쪽지가 펼쳐져 보이고 [답장하기]가 나옴 | B가 A를 차단한 채 그룹 채팅을 보는 중에 A가 전체 쪽지를 보내면 Realtime 행에는 `is_blocked_sender`가 없어, 쪽지 표시가 접기 판정보다 먼저 갈라지면 펼쳐진 쪽지와 [답장하기]가 보인다 | 기존: 조회 뷰 `chat_messages.is_blocked_sender`와 Realtime `realtimeBlockAction`(`sender_id`)으로 접음 / ★ note·note_reply 행도 같은 조회·Realtime 경로(`messageRowSchema`에 종류·`note_id`)를 타고, 접기 판정을 종류 분기보다 먼저 한다 | Task 8 Step 1·3, `src/features/chat/MessageList.tsx`·`queries.ts` | `NOTE-R12: Realtime으로 온 차단한 사람의 note 메시지도 접혀 보이고 [답장하기]가 없다` |
| (M8-T8) 빈 1대1 방에서 쪽지 창만 열어도 방이 생김 | 빈 1대1 방 화면에서 쪽지 버튼만 눌렀는데 `ensure()`가 불려 상대 목록에 원하지 않는 방이 생긴다(GRP-R21) | ★ `ensure()`는 쪽지를 실제로 보내는 순간에만 부른다 | Task 8 Step 1·3, `NoteComposer.tsx`, `app/direct/[userId].tsx` | `GRP-R21: 빈 1대1 방에서 쪽지 작성 창을 열기만 하면 ensure를 부르지 않는다` |
| (M8-T8) 받는 사람이 아닌 멤버가 답장함 | 늦게 들어온 멤버나 보낸 사람이 화면을 우회해 `submit_note_reply`를 부른다 | 기존: [답장하기]는 받는 사람에게만 보임(편의용), 판정은 DB(Task 7) | Task 8 `NoteMessage.tsx`, `20261123000805_notes.sql` `submit_note_reply` | `NOTE-R5: 영상 경로가 규칙과 다르면 거부, 받는 사람이 아니면 거부` |
| (M8-T8) 앱 검증을 건너뛴 쪽지 | 51자 글이나 방 밖 사람·본인을 받는 사람으로 넣어 `send_note`를 바로 부른다 | 기존: `schema.ts`는 편의용이고 판정은 DB(`invalid_note_body`, `invalid_recipients`, `not_member`) | Task 8 `schema.ts`, `20261123000805_notes.sql` `send_note` | `NOTE-R3: 51자·공백만 거부`, `NOTE-R1: 방 멤버가 아닌 받는 사람·본인은 거부` |
| (M8-T8) 보내기 결과 안내로 차단 사실이 드러남 | 일부 쪽지를 보낼 때 받는 사람의 차단 때문에 다른 문구·오류가 나오면 보낸 사람이 차단을 알아챈다 | 기존: DB가 차단된 경우도 `sent`로 돌려주고 `skipped` 이유는 `pending`·`daily_limit`뿐, 앱은 이 둘만 안내 | Task 8 `send.ts`·`NoteComposer.tsx` | `NOTE-R12: 1대1 방이 없는데 받는 사람이 차단했으면 일부 쪽지는 만들지 않고 결과는 sent` |
| (M8-T8) 푸시 data로 엉뚱한 경로를 엶 | 형식이 틀린 `noteId`·`roomId`로 화면 경로가 만들어진다 | 기존: `pushDataSchema` uuid 검증에 `note`·`note_reply`를 더함, 화면 데이터는 RLS가 거름 | Task 8 `src/lib/push/payload.ts`·`route.ts` | `NOTE-R4: note 푸시는 그 쪽지의 답장 화면`, `NOTE-R8: note_reply 푸시는 그 방 채팅` |
### 제안하지 않은 것
- 다시 만든 함수에 `search_path ''`가 남았는지 보는 새 테스트 — 정의를 그대로 옮기고, 현실적인 공격 시나리오가 없다(authenticated는 public 스키마에 객체를 만들 수 없음).
- `register_cron_jobs` 본문에 `care_tick`이 없는지 보는 단언 — 보안이 아니라 운영 문제다. 기존 cron 목록 테스트를 고치며 다룬다.
- 지운 푸시 카테고리를 누른 뒤 동작 — 출시 전이라 남은 알림이 없고 권한 문제가 아니다.
- (M8-T3) 닫힌 1대1 방에서 남은 사람의 기록·챌린지 쓰기 막기 — 나간 사람은 그 방을 읽지 못해 보안 위험은 아니다. GRP-R23 수락 기준으로 다룬다.
- (M8-T3) `find_direct_room`·`ensure_direct_room` anon 호출 테스트 — authenticated만 실행, uid null이면 같은 그룹 확인에서 실패한다.
- (M8-T3) 멤버 수 2 제한을 다시 들어오기(update)에도 거는 것 — 1대1 방은 초대가 막혀 다시 들어올 경로가 없다.
- (M8-T3) 그룹 수 상한을 없앤 뒤 남용 — 사용자가 결정했다(ADR-0033).

- (M8-T5) 안내 메시지 도배(만든 사람이 `set_challenge_alarms`를 반복 호출) — 푸시가 없고, 만든 사람은 원래 채팅을 쓸 수 있는 멤버라 새 공격이 아니다.
- (M8-T5) `dismiss_challenge_alarm`의 오류·무반응 차이로 run 존재가 드러남 — id가 uuid라 추측할 수 없다.
- (M8-T5) `set_challenge_alarms`·`dismiss_challenge_alarm` anon 호출 테스트 — anon 실행 회수, uid null이면 권한 확인에서 실패한다.
- (M8-T5) 기록 insert 트리거 함수 실행 권한 테스트 — 트리거 함수는 직접 부를 수 없다.
- (M8-T5) 닫힌 1대1 방 챌린지에 남은 사람에게 가는 알림 — 데이터가 두 사람 밖으로 나가지 않아 보안이 아니라 GRP-R23 동작 문제다.
- (M8-T5) 푸시 본문의 내 제목이 Expo를 거쳐 나감 — 받는 사람 본인의 제목이 본인 토큰으로만 간다.
- (M8-T7) 남의 `client_id`를 미리 써 버리는 공격 — uuid라 추측할 수 없다.
- (M8-T7) 닫힌 1대1 방 쪽지 거부의 보안 테스트 — 받는 사람이 현재 멤버여야 해서 데이터가 두 사람 밖으로 나가지 않는다. GRP-R23 동작 문제다.
- (M8-T7) 쪽지 푸시 본문에 쪽지 글을 싣는 것 — 수락 기준(NOTE-R4) 문구이고 받는 사람 본인 기기로만 간다.
- (M8-T7) 전체 쪽지의 받는 사람별 답장 상태가 멤버 모두에게 보이는 것 — NOTE-R2·R11에 따라 그룹 멤버 모두가 보는 범위다.
- (M8-T7) 답장 영상 신고 경로 점검 — 기존 메시지 신고(SOC-R5)를 그대로 쓰고 신고 코드를 바꾸지 않는다.
- (M8-T6) `challenge_alarm` data의 `runId`·`challengeId` 형식 오류 전용 테스트 — 푸시는 서버만 보내고 기존 zod uuid 검증을 따른다. 형식이 틀려도 남의 회차를 바꾸지 못한다.
- (M8-T6) 로그아웃할 때 무시 대기열 비우기 — 남은 항목은 서버에서 아무것도 하지 않고 끝나며 `runId`는 민감 정보가 아니다.
- (M8-T6) 잠금 화면에서 다른 사람이 [무시]를 누름 — 그 회차의 다시 알림만 멈추고 데이터는 드러나지 않는다.
- (M8-T6) 무시 실패 로그 내용 점검 — 대기열에는 `runId`만 있고 토큰·이메일·서명 URL이 없다.
- (M8-T6) 앱이 꺼진 상태에서 [무시]가 서버에 닿는지 — 실기기로만 확인할 수 있고 Task 10 Step 2(`[HUMAN-GATE: device]`)에 이미 있다.
- (M8-T11) `challenge_participants` 직접 insert를 막는 테스트 — M1부터 insert 정책·권한이 없고 이번 Task도 바꾸지 않는다.
- (M8-T11) 새 트리거나 RPC의 anon 호출 테스트 — 트리거 함수는 직접 부를 수 없고 `join_challenge`·`create_challenge`는 anon 실행을 이미 회수했다.
- (M8-T11) 거절할 때 내 참여 수를 알려 주는 것 — 본인 정보뿐이라 드러나는 것이 없다.
- (M8-T11) 상한 값 5에 `(값 확인 필요)` 표시 — 2026-12-06 사람이 정했다(#285).
- (M8-T13) 저장할 때마다 `set_challenge_alarms`를 부르는 것 — 진행 중 회차가 멈추고 채팅 안내가 남는 동작 문제다. 알림이 실제로 바뀌었을 때만 부르는지는 Task 13 테스트로 다룬다.
- (M8-T13) 두 RPC가 나뉘어 일부만 저장되는 것 — 권한·데이터 노출과 무관하고 오류 표시로 다룬다.
- (M8-T13) 저장하지 않은 알림 초안이 화면 상태에 남는 것 — 그 기기 화면 안에만 있고 민감 정보가 없다.

## 보안 확인

| 위험 | 대응 전(이 대응이 없으면 생기는 일) | 대응 후 | 구현 | 테스트 | 판정 |
|---|---|---|---|---|---|
| 계정 삭제 함수를 다시 만들 때 실행 권한이 풀림 | 로그인한 사용자가 `delete_account_data(<남의 uid>)`를 불러 남의 데이터를 지운다 | security definer·`search_path = ''` 유지, public·anon·authenticated 실행 회수, service_role만 실행 | `supabase/migrations/20261123000801_remove_care_nudge.sql:59-63,136-137` | `SOC-R13: authenticated 호출 거부` | 구현됨 |
| 계정 삭제가 중간에 실패해 개인정보가 남음 | 지운 표를 지우려는 줄에서 실행 중 오류가 나고 탈퇴자 데이터가 남는다 | `care_reminders`·`care_stops`·`nudges` 줄만 빼고 나머지는 000703 정의와 같게 다시 만듦 | `supabase/migrations/20261123000801_remove_care_nudge.sql:59-135` | `ADR-0033: 계정 삭제는 챙겨주기 없이도 끝까지 된다` | 구현됨 |
| cron 등록 함수를 다시 만들 때 실행 권한이 풀림 | 로그인한 사용자가 `register_cron_jobs()`를 불러 예약 작업을 다시 등록한다 | security definer·`search_path = ''`·실행 회수(service_role만) 유지 | `supabase/migrations/20261123000801_remove_care_nudge.sql:30-34,53-54` | `AUTH-R10: authenticated는 register_cron_jobs 실행 권한 없음` | 구현됨 |
| `drop ... cascade`가 다른 표의 정책까지 지워 RLS가 바뀜 | 함께 지워지는 정책이 생겨 다른 표의 접근 범위가 바뀐다 | 함수는 cascade 없이 지워 다른 정책이 쓰면 마이그레이션이 실패하게 함, cascade는 지울 표 3개에만(참조하는 뷰·FK 없음) | `supabase/migrations/20261123000801_remove_care_nudge.sql:144-168` | `ADR-0033: care_reminders·care_stops·nudges 표가 없다` | 구현됨 |
| 지운 기능의 푸시가 남아 나감 | 이전에 쌓인 `nudge`·`care_*` 대기열 행이 발송된다 | 그 행을 먼저 지우고 kind check를 `chat`·`activity`·`media_expiring`·`report`로 좁힘, Edge의 찌르기 카테고리 처리도 지움 | `supabase/migrations/20261123000801_remove_care_nudge.sql:21-25`, `supabase/functions/_shared/expo.ts` | `ADR-0033: push_outbox kind는 nudge·care_*를 거부한다` | 구현됨 |
| 차단 거르기가 빠짐 | 차단 거르기가 지울 함수 안에만 있었다면 함께 사라진다 | `send_nudge`·`care_blocked`만 지우고 채팅·활동 소식 차단 거르기와 그 테스트는 남김 | `supabase/migrations/20261123000801_remove_care_nudge.sql:144,163` | `ADR-0033: care_tick·send_nudge 함수가 없다` | 구현됨 |
| 남의 알림 설정을 바꿈 | 남의 행을 update하거나 RPC로 다른 사람의 채팅·쪽지 알림을 끈다 | 칼럼 update 권한은 주지 않고(직접 update는 42501), RPC는 `auth.uid()` 행만 바꾼다 | `supabase/migrations/20261123000802_notify_settings.sql:47-64`, `supabase/migrations/20261123000002_profiles.sql:49` | `SOC-R15: 본인만 자기 설정을 바꾼다` | 구현됨 |
| 남의 알림 설정을 읽음 | 같은 그룹 멤버가 누가 채팅 알림을 껐는지 안다 | `profiles_select`는 본인 행만, `public_profiles`에는 `notify_*` 칼럼이 없다 | `supabase/migrations/20261123000002_profiles.sql:36-38`, `supabase/migrations/20261123000802_notify_settings.sql:12-13` | `SOC-R15: 다른 사람의 알림 설정은 읽을 수 없다` | 구현됨 |
| `push_allowed`로 남의 설정을 알아냄 | `push_allowed(<남의 uid>,'chat')`를 직접 불러 남의 설정을 알아낸다 | security definer, `search_path ''`, public·anon·authenticated 실행 회수 | `supabase/migrations/20261123000802_notify_settings.sql:21-41` | `SOC-R15: push_allowed는 authenticated가 직접 부를 수 없다` | 구현됨 |
| 채팅 푸시 함수를 다시 만들 때 차단 거르기가 빠짐 | 차단한 사람에게도 채팅 푸시가 간다 | `000416` 정의에 `push_allowed` 조건 한 줄만 더함(차단 거르기·사진 본문·revoke 그대로) | `supabase/migrations/20261123000802_notify_settings.sql:74-130` | `SOC-R6: 받는 사람이 보낸 사람을 차단했으면 chat·activity push_outbox 행을 만들지 않음` | 구현됨 |
| 설정 RPC를 로그인 없이 부름 | anon이 `set_notify_settings`를 부른다 | anon 실행 회수, uid가 null이면 `not_authenticated` | `supabase/migrations/20261123000802_notify_settings.sql:56-58,67-68` | `SOC-R15: 본인만 자기 설정을 바꾼다` | 구현됨 |
| 지금 같은 그룹에 없는 사람과 1대1 방이 생김 | 함께 있던 그룹을 나간 사람에게 1대1 방을 만들어 메시지를 보낸다 | 두 사람 모두 현재 멤버인 `kind = 'group'` 그룹이 있는지 직접 확인(`shares_group_with` 안 씀) | `supabase/migrations/20261123000803_direct_rooms.sql:383-394` | `GRP-R21: 함께 있던 그룹을 나간 사람과는 새로 만들지 않는다` | 구현됨 |
| `direct_rooms`로 누가 누구와 1대1 방을 가졌는지 드러남 | 로그인한 사용자가 남의 1대1 상대를 알아낸다 | RLS on, select 정책 `is_group_member(group_id)`만, 권한은 select만 | `supabase/migrations/20261123000803_direct_rooms.sql:29,36-40` | `GRP-R3: direct_rooms는 두 사람 밖에서 0행` | 구현됨 |
| 두 사람 사이에 열린 방이 두 개 생김 | 동시 호출이나 순서를 바꾼 저장으로 방이 둘 생긴다 | `check (user_low < user_high)`, 부분 유일 인덱스, 두 사람 단위 advisory lock 뒤 찾고 만듦 | `supabase/migrations/20261123000803_direct_rooms.sql:27,32,372-378` | `GRP-R21: 두 사람 사이에 열린 방은 하나` | 구현됨 |
| 1대1 방에서 방장 권한을 씀 | 한쪽이 상대를 내보내거나 이름 바꾸기·위임·삭제를 한다 | `lock_group_as_owner`가 1대1 방이면 `direct_not_allowed`, 두 사람 모두 `member` | `supabase/migrations/20261123000803_direct_rooms.sql:173-175,397-399` | `GRP-R22: 1대1 방은 이름 바꾸기·내보내기·위임·삭제가 거부된다` | 구현됨 |
| 1대1 방에 세 번째 사람이 들어옴 | 1대1 방 초대 코드로 다른 사람을 들인다 | `create_invite`·`accept_invite`가 `direct_not_allowed`, 멤버 두 명 제한 트리거 | `supabase/migrations/20261123000803_direct_rooms.sql:61-79,230-232,283-285` | `GRP-R22: 1대1 방에는 초대 코드를 만들 수 없고 세 번째 사람이 들어올 수 없다` | 구현됨 |
| `accept_invite`를 다시 만들며 내보내기 확인이 빠짐 | 내보낸 사람이 만료 전 초대로 다시 들어온다 | `000401` 정의 바탕, 잠금 앞뒤 ban 확인 유지 | `supabase/migrations/20261123000803_direct_rooms.sql:273-275,288-290` | `GRP-R20: kick한 사람이 만료 전 초대로 accept_invite는 banned_from_group` | 구현됨 |
| 메시지 insert 정책을 다시 쓰며 사진 경로 확인이 빠짐 | 다른 그룹 경로를 가리키는 사진 메시지를 넣는다 | `000416` 정의에 닫힌 1대1 방 조건만 더함 | `supabase/migrations/20261123000803_direct_rooms.sql:109-126` | `CHAT-R5: 다른 그룹 경로·다른 id의 image_path 거부` | 구현됨 |
| 1대1 방이 있는 사용자의 계정 삭제가 중간에 실패함 | 프로필 삭제가 FK 위반으로 실패해 탈퇴자 데이터가 남는다 | 사용자 참조 `on delete set null`, 탈퇴 시 트리거가 방을 닫음 | `supabase/migrations/20261123000803_direct_rooms.sql:20-24` | `SOC-R13: 1대1 방이 있는 사용자도 계정 삭제가 끝까지 된다` | 구현됨 |
| 1대1 방 내용이 두 사람 밖으로 샘 | 같은 그룹의 제3자가 1대1 방 메시지를 조회한다 | 기존 `is_group_member` RLS, 멤버는 두 사람만 | `supabase/migrations/20261123000803_direct_rooms.sql:396-400` | `GRP-R3: 1대1 방 메시지는 두 사람 밖에서 0행` | 구현됨 |
| 차단 관계에서 1대1 방을 만듦 | 차단당한 사람이 차단한 사람에게 1대1 방을 연다 | 내가 차단했으면 `direct_blocked`, 상대가 나를 차단했으면 `direct_not_shared_group`(차단 사실 숨김) | `supabase/migrations/20261123000803_direct_rooms.sql:380-394` | `GRP-R21: 차단 관계면 만들지 않는다` | 구현됨 |
| 다른 그룹 사용자가 알림 설정을 읽음 | 다른 그룹 사람이 남의 챌린지 알림 일정을 조회한다 | RLS on, 읽기는 그 그룹 현재 멤버만 | `supabase/migrations/20261123000804_challenge_alarms.sql:41,77-81` | `SEC: 다른 그룹 사용자는 challenge_alarms 0행` | 구현됨 |
| 권한 없는 멤버가 알림을 바꿈 | 일반 멤버가 알림을 지우거나 새벽 시각으로 바꾼다 | `can_manage_challenge`로 만든 사람·owner만 | `supabase/migrations/20261123000804_challenge_alarms.sql:267-270` | `CHL-R23: 만든 사람·owner가 아니면 set_challenge_alarms 거부` | 구현됨 |
| 그룹을 나간 만든 사람이 알림을 바꿈 | 나간 만든 사람이 알림을 바꾸고 그 그룹 채팅에 안내 메시지를 넣는다 | 현재 멤버(`left_at is null`)인지 확인 | `supabase/migrations/20261123000804_challenge_alarms.sql:268` | `CHL-R23: 그룹을 나간 만든 사람은 set_challenge_alarms 거부` | 구현됨 |
| 알림·회차 표를 직접 써서 규칙을 우회함 | 표에 직접 넣어 권한·3개 상한을 건너뛰거나 자기 회차를 바꾼다 | 두 표 `revoke all` 후 select만, 쓰기 정책 없음 | `supabase/migrations/20261123000804_challenge_alarms.sql:77-78,104-105` | `SEC: challenge_alarms·challenge_alarm_runs 직접 insert/update/delete 거부` | 구현됨 |
| 남의 회차를 무시함 | 다른 사람의 `run_id`로 그 사람의 다시 알림을 끈다 | 본인 회차만 바뀜(`user_id = v_uid`) | `supabase/migrations/20261123000804_challenge_alarms.sql:391-393` | `CHL-R21: 남의 run은 dismiss 못함` | 구현됨 |
| 남의 회차를 읽음 | 같은 그룹 멤버가 누가 무시했고 누가 기록하지 않았는지 본다 | select는 본인 행만 | `supabase/migrations/20261123000804_challenge_alarms.sql:106-108` | `SEC: 같은 그룹 다른 사용자는 challenge_alarm_runs 0행` | 구현됨 |
| tick을 사용자가 직접 부름 | 로그인한 사용자가 tick을 반복해 불러 푸시를 넣는다 | security definer·`search_path ''`, public·anon·authenticated 실행 회수(service_role만), 내부 함수도 회수 | `supabase/migrations/20261123000804_challenge_alarms.sql:434-439,532-533` | `SEC: challenge_alarm_tick은 authenticated가 부를 수 없다` | 구현됨 |
| 나가거나 내보내진 사람에게 알림이 계속 감 | 내보낸 사람이 매일 그 그룹 챌린지 제목이 담긴 푸시를 받는다 | `challenge_alarm_block`이 `left_at is null` 확인, 첫 알림·다시 알림 모두 | `supabase/migrations/20261123000804_challenge_alarms.sql:182-188,470,501` | `CHL-R20: 그룹을 나간(내보내진) 참여자에게는 보내지 않는다` | 구현됨 |
| 남의 내 제목이 새어 나감 | 다른 참여자의 내 제목이 푸시나 채팅에 드러난다 | 푸시는 받는 사람 기준 `receiver_title`, 안내 메시지는 기본 제목만 | `supabase/migrations/20261123000804_challenge_alarms.sql:224,365-369` | `CHL-R20: 내 제목이 없는 참여자는 기본 제목을 받는다`, `CHL-R23: 안내 메시지는 기본 제목을 쓴다(바꾼 사람의 내 제목이 아님)` | 구현됨 |
| 챌린지 알림을 끈 사람에게 보냄 | 설정에서 챌린지 알림을 껐는데 푸시가 간다 | `push_allowed(user, 'challenge_alarm')`로 거름 | `supabase/migrations/20261123000804_challenge_alarms.sql:198-200` | `CHL-R20: 오늘 기록한 사람·기록 제한 다 채운 사람·notify_challenge 끈 사람·시작 전/끝난 챌린지는 보내지 않는다` | 구현됨 |
| 알림 폭주(남용) | 만든 사람이 알림을 많이 두거나 간격을 좁혀 푸시를 쏟아낸다 | 간격·횟수 check, 챌린지당 3개·겹침 트리거(챌린지 행 잠금) | `supabase/migrations/20261123000804_challenge_alarms.sql:9-13,46-74` | `CHL-R19: 알림 4개째는 거부`, `CHL-R19: 간격 15분·횟수 4·한쪽만 null 거부` | 구현됨 |
| 같은 회차 푸시가 두 번 나감 | cron이 겹치거나 늦게 돌아 같은 알림이 두 번 간다 | `unique (alarm_id, user_id, day_key)`, `on conflict do nothing`, `for update of r skip locked` | `supabase/migrations/20261123000804_challenge_alarms.sql:97,477-482,495` | `CHL-R20: tick을 같은 시각에 두 번 불러도 푸시는 1건` | 구현됨 |
| 탈퇴나 그룹 삭제가 FK 때문에 중간에 실패함 | 계정 삭제가 FK 위반으로 멈춰 데이터가 남는다 | `challenge_id`·`alarm_id`·`user_id` 참조 `on delete cascade` | `supabase/migrations/20261123000804_challenge_alarms.sql:34,90-91` | `SOC-R13: 챌린지 알림 회차가 있는 사용자도 계정 삭제가 끝까지 된다` | 구현됨 |
| 일부 쪽지 답장이 1대1 방 밖으로 샘 | 같은 그룹 제3자가 A→B 쪽지·답장 행, 메시지, 영상을 읽음 | 쪽지 RLS는 방 멤버만, 영상 경로 첫 폴더가 `room_id`라 `records_objects_select`가 두 사람만 허용 | `supabase/migrations/20261123000805_notes.sql` `notes_select`·`note_recipients_select` | `NOTE-R11: 일부 쪽지 답장은 같은 그룹 제3자에게 0행, Storage도 거부` | 구현됨 |
| 답장 영상 올리기 규칙을 느슨하게 만듦 | 멤버가 방 폴더에 아무 파일이나 올림 | `records_object_path_ok`는 그대로, 답장 전용 `note_reply_object_path_ok`(받는 사람 본인, 현재 멤버, 답장 전)와 insert·update 정책을 따로 둠 | `supabase/migrations/20261123000805_notes.sql` `note_replies_objects_insert`·`_update` | `NOTE-R11: 일부 쪽지 답장은 같은 그룹 제3자에게 0행, Storage도 거부` | 구현됨 |
| `p_video_path`로 남의 파일을 가리킴 | 남의 기록 영상을 자기 답장처럼 보이고 정리 때 그 파일이 지워짐 | 경로가 `{room_id}/notes/{note_id}/{uid}-{client_id}.mp4`와 정확히 같을 때만 받음 | `supabase/migrations/20261123000805_notes.sql` `submit_note_reply` | `NOTE-R5: 영상 경로가 규칙과 다르면 거부, 받는 사람이 아니면 거부` | 구현됨 |
| 저장된 답장 영상을 바꿔 끼움 | 저장 뒤 같은 경로에 다른 영상을 덮어씀 | 경로 확인 함수가 `replied_at is null`일 때만 참이라 저장 뒤 update·insert 모두 42501 | `supabase/migrations/20261123000805_notes.sql` `note_reply_object_path_ok` | `NOTE-R6: 저장된 답장 영상 파일은 덮어쓸 수 없다` | 구현됨 |
| 방 밖 사람이 쪽지를 보냄 | 다른 그룹 사람이 그 그룹 멤버에게 푸시와 메시지를 넣음 | 현재 멤버가 아니면 `not_member`, outbox 0행 | `supabase/migrations/20261123000805_notes.sql` `send_note` | `NOTE-R1: 방 멤버가 아닌 사람이 보낸 쪽지는 거부되고 push_outbox 행이 없다` | 구현됨 |
| 쪽지 메시지를 직접 만들어 냄 | `type='note'` 메시지나 남의 `note_id`가 붙은 메시지를 직접 넣음 | insert 정책은 text·image만, `note_id` 열 권한 없음, `messages_note_id_check` | `supabase/migrations/20261123000805_notes.sql` `messages_note_id_check` | `SEC: 사용자는 note·note_reply 메시지와 note_id를 직접 넣을 수 없다` | 구현됨 |
| 표·RPC를 직접 써서 규칙을 우회함 | 표에 직접 쓰거나 anon이 RPC를 부름 | 두 표 `revoke all` 뒤 select만, RPC는 security definer·`search_path ''`·anon 회수, `create_note`는 authenticated도 회수 | `supabase/migrations/20261123000805_notes.sql` | `SEC: notes·note_recipients 직접 insert/update 거부, RPC는 anon 거부` | 구현됨 |
| 남의 쪽지에 답장 | 받는 사람이 아닌 멤버가 답장을 올림 | `recipient_id = auth.uid()` 행이 없으면 `note_not_found` | `supabase/migrations/20261123000805_notes.sql` `submit_note_reply` | `NOTE-R5: 영상 경로가 규칙과 다르면 거부, 받는 사람이 아니면 거부` | 구현됨 |
| 기한·한 번 규칙 우회 | 두 번 답하거나 기한 뒤에 답함 | `client_id` 유일 제약, 재시도는 같은 결과, 찍은 시각 기준 기한·24시간 확인 | `supabase/migrations/20261123000805_notes.sql` `submit_note_reply` | `NOTE-R6: 두 번째 답장 거부`, `NOTE-R5: 같은 client_id 답장은 한 번만`, `NOTE-R7: 기한 뒤에 찍은 답장은 거부`, `NOTE-R7: 찍은 지 24시간 넘어 올린 답장은 거부` | 구현됨 |
| 나간 사람·차단 관계의 답장 | 나간 사람이 답하거나 차단 관계에서 답장이 감 | 두 사람 현재 멤버, 닫힌 방, 양방향 차단 확인 | `supabase/migrations/20261123000805_notes.sql` `submit_note_reply` | `NOTE-R7: 나간 사람·차단 관계 답장 거부` | 구현됨 |
| 차단한 사람에게 쪽지·푸시가 감 | B가 A를 차단했는데 A의 쪽지 푸시가 B에게 감 | 받는 사람이 차단했으면 쪽지는 만들되 그 사람에게 푸시를 만들지 않음 | `supabase/migrations/20261123000805_notes.sql` `create_note` | `NOTE-R12: 받는 사람이 보낸 사람을 차단해도 쪽지는 만들어지고 접혀 보이며 그 사람에게 푸시가 없다` | 구현됨 |
| 일부 쪽지의 1대1 방 만들기 오류로 차단이 드러남 | `ensure_direct_room` 차단 오류로 보낸 사람이 알아챔 | 열린 1대1 방이 없고 받는 사람이 차단했으면 `ensure_direct_room`을 부르지 않고 오류 없이 `sent`에 넣음 | `supabase/migrations/20261123000805_notes.sql` `send_note` | `NOTE-R12: 1대1 방이 없는데 받는 사람이 차단했으면 일부 쪽지는 만들지 않고 결과는 sent` | 구현됨 |
| 쪽지 알림을 끈 사람에게 푸시 | 쪽지 알림을 껐는데 쪽지·답장 푸시가 감 | `push_allowed(r,'note')`, `push_allowed(sender,'note_reply')` | `supabase/migrations/20261123000805_notes.sql` `create_note`·`submit_note_reply` | `NOTE-R4: notify_note 끈 받는 사람은 push 없음, chat_muted여도 push 있음` | 구현됨 |
| 채팅 푸시에서 차단 거르기가 빠짐 | 전체 쪽지 답장의 채팅 푸시가 답한 사람을 차단한 멤버에게 감 | 현재 멤버, `chat_muted`, `has_blocked`, `push_allowed('chat')` 조건, 차단 멤버 0건 단언 | `supabase/migrations/20261123000805_notes.sql` `submit_note_reply` | `NOTE-R8: 답장하면 보낸 사람에게 note_reply push 1건, 전체 쪽지면 나머지 멤버에게 chat push, 보낸 사람은 chat push 없음` | 구현됨 |
| 쪽지 폭주(남용) | 한 사람에게 쪽지 푸시를 계속 보냄 | 답 기다리는 쪽지 1개·하루 10개, 보낸 사람 단위 advisory lock | `supabase/migrations/20261123000805_notes.sql` `send_note` | `NOTE-R9: 답 안 한 쪽지가 있으면 그 사람은 skipped pending`, `NOTE-R9: 하루 11번째는 skipped daily_limit` | 구현됨 |
| 탈퇴 뒤 답장 영상 파일이 남음 | 보낸 쪽지가 cascade로 지워지며 남의 답장 영상이 정리에서 빠짐 | 보낸 쪽지와 내 답장의 `video_path`를 모두 `storage_deletions`에 넣음 | `supabase/migrations/20261123000805_notes.sql` `delete_account_data` 2-1 | `SOC-R13: 탈퇴하면 보낸 쪽지와 찍은 답장 영상이 지워진다` | 구현됨 |
| 탈퇴 함수를 다시 만들며 실행 권한이 풀림 | 로그인한 사용자가 남의 uid로 탈퇴 함수를 부름 | public·anon·authenticated 회수, service_role만 | `supabase/migrations/20261123000805_notes.sql` `delete_account_data` | `SOC-R13: authenticated 호출 거부` | 구현됨 |
| 1년 보관 위반 | 답장 영상이 1년 뒤에도 남음 | `expire_record_media`에 답장 영상 정리(`captured_at` + 1년), 같은 경로를 두 번 넣지 않음 | `supabase/migrations/20261123000805_notes.sql` `expire_record_media` | `NOTE-R10: 1년 지난 답장 영상은 정리 작업이 지우고 만료 알림 수에는 세지 않는다` | 구현됨 |
| 방 삭제 때 실패하거나 파일이 남음 | 마지막 멤버 탈퇴가 FK 위반으로 실패함 | `notes.room_id`·`note_recipients.note_id` `on delete cascade`, 방 폴더 prefix 정리에 포함 | `supabase/migrations/20261123000805_notes.sql` `notes`·`note_recipients` | `SOC-R13: 쪽지가 있는 방의 마지막 멤버도 계정 삭제가 끝까지 되고 답장 영상 prefix가 정리 예약된다` | 구현됨 |
| 신고로 숨긴 답장 영상이 보임 | 신고해 숨긴 답장의 영상 경로·메모를 `note_recipients`로 계속 읽음 | `note_recipients_select`가 답장 메시지 숨김(`is_hidden_for_me`)을 따름(답한 본인 제외) | `supabase/migrations/20261123000805_notes.sql` `note_recipients_select` | `NOTE-R11: 신고해 숨긴 답장은 신고한 사람에게 답장 행도 보이지 않는다` | 구현됨 |
| (M8-T4) 1대1 방을 열 수 없을 때 나를 차단한 사실이 드러남 | 상대가 나를 차단했을 때 "같은 그룹 아님"과 다른 문구가 떠서 차단 사실을 알게 된다 | DB는 상대 차단을 `direct_not_shared_group`으로, 앱은 `direct_blocked`·`direct_not_shared_group`을 중립 문구 하나로 보인다(버튼·첫 보내기 모두 `directErrorMessage`) | `src/features/direct/errors.ts:6-11`, `src/features/direct/first-send.ts:24-26` | `SOC-R12: 1대1 방을 열 수 없을 때 차단·같은 그룹 아님 모두 같은 문구` | 구현됨 |
| (M8-T4) 열어 보기만 해도 방이 생김 | "1대1 채팅"만 눌러도 상대 목록에 원하지 않는 방이 생긴다 | 버튼은 `find_direct_room`만, `ensure_direct_room`은 첫 보내기 때만 | `src/features/direct/OpenDirectButton.tsx:30-42`, `src/features/direct/first-send.ts:14-27` | `GRP-R21: 방이 없으면 빈 방 화면으로 가고 첫 보내기 전까지 ensure를 부르지 않는다` | 구현됨 |
| (M8-T4) 1대1 방에서 방장 기능·초대를 씀 | 설정 화면에 남은 이름 바꾸기·내보내기·초대 버튼을 쓴다 | 화면은 채팅 알림 끄기·나가기만(`roomSettingsSections`), DB는 `direct_not_allowed`로 거부 | `src/features/direct/room-menus.ts:13-17`, `app/(modals)/group-info/[id].tsx` | `GRP-R22: 1대1 방은 이름 바꾸기·내보내기·위임·삭제가 거부된다` | 구현됨 |
| (M8-T4) 닫힌 1대1 방에 계속 보냄 | 상대가 나간 뒤에도 남은 사람이 메시지를 넣는다 | DB 메시지 insert 정책이 거부(42501), 앱은 입력칸 대신 안내를 보이고 42501을 같은 안내로 다룸 | `src/features/direct/errors.ts:14-32`, `src/features/chat/ChatRoom.tsx` | `GRP-R23: 한 사람이 나가면 closed_at이 차고 남은 사람은 읽기만 된다` | 구현됨 |
| (M8-T4) 1대1 방에 상대의 "알림 꺼짐"이 표시됨 | 상대가 알림을 끈 사실이 내 화면에 뜬다 | 목록은 `fetchMutedRoomIds`, 채팅 머리는 `fetchChatMuted`로 내 멤버 행(`user_id = 나`)만 읽음 | `src/features/direct/queries.ts:118-129`, `src/features/chat/queries.ts:199-208` | `CHAT-R17: 상대만 채팅 알림을 끈 1대1 방에는 "알림 꺼짐"이 보이지 않는다` | 구현됨 |
| (M8-T6) 권한 없는 멤버가 수정 화면에서 알림을 바꿈 | 만든 사람·owner가 아닌 멤버나 그룹을 나간 만든 사람이 RPC를 바로 불러 알림을 바꾼다 | 화면은 편의용, `set_challenge_alarms`가 `can_manage_challenge`로 판정, anon 실행 불가 | `supabase/migrations/20261123000804_challenge_alarms.sql:268,373-374`, `app/(modals)/challenge-edit/[id].tsx` | `CHL-R23: 만든 사람·owner가 아니면 set_challenge_alarms 거부`, `CHL-R23: 그룹을 나간 만든 사람은 set_challenge_alarms 거부` | 구현됨 |
| (M8-T6) 무시 대기열이 다른 사람 회차를 멈춤 | 계정을 바꿔 로그인한 뒤 남은 runId나 조작한 runId로 남의 다시 알림이 멈춘다 | DB가 본인·멈추지 않은 회차만 바꾸고 그 밖은 성공으로 끝냄, 대기열에는 runId(uuid)만 최대 20개 | `supabase/migrations/20261123000804_challenge_alarms.sql:393,396-397`, `src/features/challenge-alarms/dismiss-queue.ts:19,48-72` | `CHL-R21: 남의 run은 dismiss 못함`, `CHL-R22: 무시 응답은 dismiss를 부르고 실패하면 대기열에 남겨 다음 실행 때 보낸다` | 구현됨 |
| (M8-T6) 알림 편집 값으로 규칙을 우회함 | 앱 검증을 건너뛰고 4개째 알림이나 15분 간격을 RPC로 넣는다 | `alarmSchema`는 편의용, 개수는 트리거·간격·횟수·한쪽만 null은 check가 거부 | `supabase/migrations/20261123000804_challenge_alarms.sql:10-13,58`, `src/features/challenge-alarms/schema.ts:35` | `CHL-R19: 알림 4개째는 거부`, `CHL-R19: 간격 15분·횟수 4·한쪽만 null 거부` | 구현됨 |
| (M8-T6) 알림 버튼 [기록하기]로 기록 규칙을 우회함 | 푸시 data의 `challengeId`로 참여하지 않은 챌린지 촬영 화면을 열어 기록을 넣는다 | 푸시 data는 uuid만 받도록 zod 검사, 기록할 수 없으면 챌린지 탭, 기록 insert는 DB RLS·트리거가 판정 | `src/features/challenge-alarms/notification.ts:23-28` | `CHL-R22: [기록하기]는 지금 기록할 수 있으면 촬영 화면, 아니면 챌린지 탭` | 구현됨 |
| (M8-T8) 차단한 사람의 쪽지가 펼쳐져 보이고 [답장하기]가 나옴 | 그룹 채팅을 보는 중에 차단한 사람의 쪽지가 Realtime으로 오면 펼쳐진 쪽지와 [답장하기]가 보인다 | note·note_reply 행도 같은 조회·Realtime 경로(`messageRowSchema` 종류·`note_id`), `realtimeBlockAction`이 차단 표시를 채우고 접기 판정이 종류 분기보다 먼저 | `src/features/chat/MessageList.tsx:135`, `src/features/chat/queries.ts:29,39`, `src/features/chat/blocked.ts:27-30` | `NOTE-R12: Realtime으로 온 차단한 사람의 note 메시지도 접혀 보이고 [답장하기]가 없다` | 구현됨 |
| (M8-T8) 빈 1대1 방에서 쪽지 창만 열어도 방이 생김 | 쪽지 버튼만 눌러도 상대 목록에 원하지 않는 1대1 방이 생긴다 | 창 열기는 창만 열고 `ensure()`는 실제로 보낼 때 한 번만 부름 | `src/features/notes/first-note.ts:32-33,60`, `app/direct/[userId].tsx:45-49,92-101` | `GRP-R21: 빈 1대1 방에서 쪽지 작성 창을 열기만 하면 ensure를 부르지 않는다` | 구현됨 |
| (M8-T8) 받는 사람이 아닌 멤버가 답장함 | 화면을 우회해 `submit_note_reply`를 부르면 남의 쪽지에 답장이 붙는다 | [답장하기]는 받는 사람 본인에게만(편의용), 판정은 DB | `src/features/notes/NoteMessage.tsx:42-45`, `supabase/migrations/20261123000805_notes.sql:387-388,411-414` | `NOTE-R5: 영상 경로가 규칙과 다르면 거부, 받는 사람이 아니면 거부` | 구현됨 |
| (M8-T8) 앱 검증을 건너뛴 쪽지 | 51자 글이나 방 밖 사람·본인을 받는 사람으로 넣어 RPC를 바로 부르면 저장된다 | `noteBodySchema`는 편의용, DB `send_note`가 거부 | `src/features/notes/schema.ts:11-15`, `supabase/migrations/20261123000805_notes.sql:214,235,255,260` | `NOTE-R3: 51자·공백만 거부`, `NOTE-R1: 방 멤버가 아닌 받는 사람·본인은 거부` | 구현됨 |
| (M8-T8) 보내기 결과 안내로 차단 사실이 드러남 | 받는 사람의 차단 때문에 다른 문구·오류가 나오면 보낸 사람이 차단을 알아챈다 | DB는 차단도 `sent`, 앱은 `pending`·`daily_limit`만 안내, 오류는 정해진 문구, 빈 1대1 방은 중립 문구 `directErrorMessage` | `supabase/migrations/20261123000805_notes.sql:293-307`, `src/features/notes/send.ts:89`, `src/features/notes/composer-logic.ts:39-42,64-66` | `NOTE-R12: 1대1 방이 없는데 받는 사람이 차단했으면 일부 쪽지는 만들지 않고 결과는 sent` | 구현됨 |
| (M8-T8) 푸시 data로 엉뚱한 경로를 엶 | 형식이 틀린 `noteId`·`roomId`가 화면 경로에 들어간다 | `pushDataSchema`에 `note`·`note_reply` 변형, uuid 검증 | `src/lib/push/payload.ts:23-24`, `src/lib/push/route.ts:22-27` | `NOTE-R4: note 푸시는 그 쪽지의 답장 화면`, `NOTE-R8: note_reply 푸시는 그 방 채팅` | 구현됨 |
| (M8-T12) 상대가 내 방 이름을 읽음 | 상대나 다른 멤버가 내 애칭을 읽음 | 별도 표 `direct_room_names` RLS, select는 본인 행만, anon 권한 없음 | `supabase/migrations/20261123000807_direct_room_names.sql:13-29` | `GRP-R22: 1대1 방 이름은 본인만 읽고 쓴다` | 구현됨 |
| (M8-T12) 남의 방, 나간 방, 일반 그룹에 이름을 씀 | 남의 id나 닫힌 방·일반 그룹에 행을 남김 | 쓰기 정책 없음, `set_direct_room_name`이 본인·현재 멤버·`kind = 'direct'`·열린 방을 확인 | `supabase/migrations/20261123000807_direct_room_names.sql:34-78` | `GRP-R22: 나간 방·남의 방·일반 그룹에는 방 이름을 쓸 수 없다` | 구현됨 |
| (M8-T12) 길이 제한을 앱에서만 강제함 | 1000자·공백만 있는 이름이 푸시 제목에 쓰임 | DB check 1~20자·`btrim`, RPC가 trim·빈 값이면 지움·21자 이상 거부 | `supabase/migrations/20261123000807_direct_room_names.sql:16,63-75` | `GRP-R22: 방 이름은 1~20자(앞뒤 공백 제외), 지우면 행이 없어진다` | 구현됨 |
| (M8-T12) 푸시 제목에 상대가 정한 이름이 들어감 | 상대가 정한 애칭이 내 푸시 제목에 뜸 | `push_outbox` BEFORE INSERT 트리거가 받는 사람(`user_id`) 이름으로만 바꿈, 일반 그룹은 그대로 | `supabase/migrations/20261123000807_direct_room_names.sql:83-121` | `CHAT-R8: 1대1 방 알림 제목은 받는 사람이 정한 방 이름, 없으면 보낸 사람 닉네임` | 구현됨 |
| (M8-T12) 제목 helper가 RPC로 열림 | authenticated가 helper로 상대의 방 이름을 읽음 | `direct_room_name_for` `search_path = ''`, public·anon·authenticated 회수 | `supabase/migrations/20261123000807_direct_room_names.sql:83-95` | `GRP-R22: 방 이름 helper는 authenticated가 부를 수 없다` | 구현됨 |
| (M8-T12) 다시 정의할 때 search_path·권한이 빠짐 | 새 함수에 `search_path`가 빠지거나 anon 실행이 열림 | 기존 네 함수는 다시 정의하지 않음, 새 함수 셋은 `search_path = ''`, 트리거·helper 회수, RPC는 authenticated만 | `supabase/migrations/20261123000807_direct_room_names.sql:37-39,77-78,95,117` | `GRP-R22: 푸시 제목 트리거·helper·RPC는 search_path가 비어 있고 anon이 부를 수 없다` | 구현됨 |
| (M8-T12) Realtime으로 방 이름이 새어 나감 | 상대가 변경 이벤트를 구독해 받음 | publication에 넣지 않음, 앱은 저장 뒤 `directKeys.roomsAll`을 다시 읽음 | `supabase/migrations/20261123000807_direct_room_names.sql:3`, `src/features/direct/hooks.ts` | `GRP-R22: 방 이름 표는 Realtime에 들어 있지 않다` | 구현됨 |
| (M8-T12) 탈퇴 뒤 이름이 남음 | 탈퇴한 사람의 애칭 행이 남음 | `user_id`·`group_id` `on delete cascade` | `supabase/migrations/20261123000807_direct_room_names.sql:14-15` | `GRP-R22: 탈퇴하면 내 방 이름이 지워진다` | 구현됨 |
| (M8-T13) 권한 없는 사람이 고치기 화면을 거치지 않고 알림을 바꿈 | 만든 사람도 방장도 아닌 멤버, 다른 그룹 사용자, 그룹을 나간 만든 사람이 `set_challenge_alarms`를 직접 불러 남의 챌린지 알림을 바꾼다 | RPC가 `can_manage_challenge`로 판정해 `not_allowed`, anon은 실행 권한 없음. 이번 변경은 화면만 바꾸고 RPC는 그대로 | `supabase/migrations/20261123000804_challenge_alarms.sql:270` | `CHL-R23: 만든 사람·owner가 아니면 set_challenge_alarms 거부` | 구현됨 |
| (M8-T13) 저장 흐름을 바꾸며 앱 검증이 빠져 규칙을 우회함 | 4개째 알림이나 허용하지 않는 간격을 RPC로 바로 보내 DB에 들어간다 | 개수 상한은 트리거(`alarm_limit_reached`), 간격·횟수·요일은 check 제약이 거부한다. 앱의 `planAlarmSave` 검증은 편의용 | `supabase/migrations/20261123000804_challenge_alarms.sql:10-11,35,55-58` | `CHL-R19: 알림 4개째는 거부` | 구현됨 |
| (M8-T11) 참여하기로 상한을 넘김 | `join_challenge`를 바로 불러 6번째 챌린지에 참여한다 | 참여 행 insert 전 트리거가 세서 5개면 `challenge_participation_limit`로 거부 | `supabase/migrations/20261123000806_challenge_participation_limit.sql:14-44` | `CHL-R24: 끝나지 않은 챌린지 5개에 참여 중이면 6번째 참여는 거부` | 구현됨 |
| (M8-T11) 만들기로 상한을 넘김 | 만든 사람을 참여 행으로 넣는 `create_challenge` 경로로 6번째가 된다 | 같은 트리거가 만들기도 거부하고 챌린지 행도 남지 않음 | `supabase/migrations/20261123000806_challenge_participation_limit.sql:42-44` | `CHL-R24: 끝나지 않은 챌린지 5개에 참여 중이면 새 챌린지 만들기도 거부` | 구현됨 |
| (M8-T11) 동시 요청으로 상한을 넘김 | 요청을 한꺼번에 보내 세기와 넣기 사이 틈으로 6개 이상이 된다 | 세기 전에 사람 단위 `pg_advisory_xact_lock(hashtext(...))`, 함수 정의로 순서 단언 | `supabase/migrations/20261123000806_challenge_participation_limit.sql:22` | `CHL-R24: 동시에 참여해도 5개를 넘지 않는다` | 구현됨 |
| (M8-T11) 시작 전 챌린지를 세지 않아 상한이 비어 버림 | 시작일이 미래인 챌린지에 개수 제한 없이 참여·만들기를 한다 | 끝남은 `public.current_day_key() <= c.end_date`로만 판정해 시작 전도 셈 | `supabase/migrations/20261123000806_challenge_participation_limit.sql:33` | `CHL-R24: 시작 전 챌린지도 센다` | 구현됨 |
| (M8-T11) 세는 대상을 잘못 고름 | `auth.uid()`로 세면 다른 경로로 들어온 참여 행이 빠진다 | `NEW.user_id`로 셈, `security definer`·`search_path = ''`·실행 권한 회수. 테스트가 관리자 insert 거부·`proconfig`·실행 권한까지 단언 | `supabase/migrations/20261123000806_challenge_participation_limit.sql:17-18,31,40` | `CHL-R24: 여러 방 참여를 합쳐 센다` | 구현됨 |
| (M8-T11) 나간 방 참여로 남의 한도를 막음 | 내보내진 사람이 화면에서 취소할 수 없는 참여 때문에 새 참여가 막힌다 | `left_at`이 채워질 때 그 방의 끝나지 않은 참여 행을 지움(끝난 참여는 남음), 참여하기와 같은 사람 단위 잠금 | `supabase/migrations/20261123000806_challenge_participation_limit.sql:48-72` | `GRP-R13: 내보내면 그 그룹의 끝나지 않은 챌린지 참여도 끝난다` | 구현됨 |
| (M8-T11) 끝난 챌린지를 되살려 상한을 피함 | 지난 종료일로 만든 뒤 종료일을 늘려 진행 중 챌린지를 5개보다 많이 갖는다 | 지난 종료일 만들기 `challenge_end_in_past`, 끝난 챌린지 종료일 변경 `challenge_ended` 거부 | `supabase/migrations/20261123000806_challenge_participation_limit.sql:165,301` | `CHL-R25: 끝난 챌린지는 종료일을 바꿀 수 없다` | 구현됨 |
| (M8-T11) 이 마이그레이션 전에 나간 방의 참여 행이 남아 한도를 막음 | 이번 변경 전에 내보내진 사람의 남은 참여 행이 세져 새 참여가 막힌다 | 지금 멤버(`left_at is null`)인 방만 셈, 마이그레이션에서 나간 멤버의 끝나지 않은 참여 행을 한 번 지움 | `supabase/migrations/20261123000806_challenge_participation_limit.sql:29-30,76-82` | `CHL-R24: 이미 나간 방에 남은 참여 행은 세지 않는다` | 구현됨 |

## HUMAN-GATE 상태

| ID | 단계 | 상태 | blocks | 산출물 | 이슈 |
|---|---|---|---|---|---|
| M8-T10 | M8 | 남음 |  | M8 완료 판정(실기기·Mac 빌드 확인, Task 10) | #277 |
| M8-T10-S2 | M8 | 남음 |  | 앱이 꺼진 상태의 [무시]·쪽지 푸시 촬영 화면 실기기 확인 | #278 |
| M8-T10-S3 | M8 | 남음 |  | iOS 새김·알림 버튼 Mac 빌드 확인 | #279 |
| M8-T14-S1 | M8 | 남음 |  | 마이그레이션 801~805 호스팅 DB 반영과 타입 다시 생성 | #306 |

## 다음 단계에 넘기는 것
- `groups.kind`, `direct_rooms`, `ensure_direct_room`/`find_direct_room`.
- `push_allowed(p_user, p_kind)`와 `profiles.notify_*`(활동 소식을 묶는 것은 #224 몫).
- `challenge_alarm_tick`, `challenge_alarm_runs`, 알림 카테고리 `challenge_alarm`.
- `notes`, `note_recipients`, `messages.type` `'note'`·`'note_reply'`.

## 반영하지 않은 제안과 이유
- #252(쪽지 글 `topText`를 합친 영상에 새길 때 그룹 밖 공유 범위): 이번 PR(M8-T1)에서는 고치지 않는다. 쪽지 답장 촬영·새김을 만드는 M8-T9 Step 6에서 구현 전 보안 검토로 확인하고, 스펙에 없는 판단이면 결정 요청으로 올린다. 이슈는 M8-T9 PR에서 닫는다.
- #283 — 이미 고쳐짐: 2026-12-06 plan-cascade(in, M8-T5)에서 Task 3 Step 1 차단 문구를 결정대로 고침. M8-T5 PR에서 닫는다.
- #284: M8-T4(1대1 방 앱 문구)에서 다룸
- #285(끝나지 않은 챌린지 참여 5개 상한): 이번 PR(M8-T4)에서 고치지 않는다. Task 11에서 다룬다(Step 1 수락 기준·ADR 사람 확인 PR 먼저).
- #286(1대1 방 나만 보는 방 이름): 이번 PR(M8-T4)에서 고치지 않는다. Task 12에서 `roomTitle`을 넓혀 다룬다(Step 1 수락 기준 사람 확인 PR 먼저, Depends on M8-T4).
- #296: PR #297(M8-T7)에서 처리
- #294: Task 13으로 넣음(M8-T7 plan-cascade). M8-T6 작업자는 'M8 뒤 Task에서 처리'로 적었음
- #298: Task 9 Step 7로 넣음
- #299: 이 Task 14로 반영함(게이트 이슈는 따로 만듦, M8-T14-S1)
- #298(쪽지 답장 영상을 채팅 답장으로 붙이면 인용 줄이 빈칸): 이번 PR(M8-T8)에서 고치지 않는다. 인용 문구가 스펙에 없어 결정 요청이 먼저다. 쪽지 답장을 만드는 M8-T9에서 다룬다.
- #299(M8 호스팅 반영 게이트 표 추가): 이번 PR(M8-T8) 범위 밖. #257과 묶어 처리한다.

## 진행
- 2026-12-03: 설계(#225) 승인, 수락 기준·ADR-0033 반영, 계획 작성.
- 2026-12-05: M8-T1 끝(챙겨주기·찌르기 걷어 내기, 마이그레이션 `20261123000801_remove_care_nudge.sql`, #231 문서 정리 포함). 리뷰 통과, 보안 확인 6/6 구현됨.
- 2026-12-05: M8-T2 끝(알림 종류별 설정, 마이그레이션 `20261123000802_notify_settings.sql`, `src/features/notify-settings/`, 설정 화면 '알림 설정' 묶음). 리뷰 지적(연달아 바꿀 때 되돌림·다시 읽기) 고침, 보안 확인 5/5 구현됨.
- 2026-12-05: M8-T3 끝(1대1 방 DB, 마이그레이션 `20261123000803_direct_rooms.sql`, 그룹 수 상한 없앰). DB 테스트 469건 통과.
- 2026-12-06: M8-T4 끝(1대1 방 열기·표시, 빈 방 첫 보내기, 1대1 방 설정 메뉴 제한, 알림 꺼짐 표시, null 그룹 이름 대응). 리뷰 중요 지적 2건(첫 보내기 이동 경쟁, 다시 보내기 중복) 고침. 보안 확인 5/5 구현됨.

- 2026-12-06: M8-T5 끝(챌린지 알림 DB, 마이그레이션 `20261123000804_challenge_alarms.sql`, 1분 tick `challenge-alarm-tick`). 리뷰 지적(하루 경계, 늦은 tick, 같은 설정 다시 저장, 24:00) 고침, DB 테스트 506건 통과, 보안 확인 13/13 구현됨.
- 2026-12-08: M8-T7 끝(쪽지 DB, 마이그레이션 `20261123000805_notes.sql`, 테스트 `supabase/tests/notes.test.ts`). 리뷰 지적(신고로 숨긴 답장 행, 같은 client_id 동시 답장) 고침, 보안 확인 20/20 구현됨. DB 테스트 540건 통과. 결정 M8-쪽지 차단 숨김(C)을 반영해 NOTE-R12 테스트를 5건으로 다시 씀.
- 2026-12-07: M8-T6 끝(챌린지 알림 앱, `src/features/challenge-alarms/`, 만들기 4단계 안 선택 절·수정 화면 알림 절, 알림 버튼 [기록하기]·[무시], 무시 대기열). CHL-R23 안내 생략 예외 문서 반영(#291). 리뷰 통과(치명·중요 없음), 보안 확인 4/4 구현됨.
- 2026-12-08: M8-T8 끝(쪽지 보내기 창·채팅 속 쪽지와 답장 표시·푸시 이동, `src/features/notes/`). 리뷰 중요 지적 2건(빈 1대1 방에서 방을 못 만들 때 문구, 빠진 사람이 있을 때 방으로 옮겨 안내가 사라짐)과 사소 2건(만료 시각 다시 그리기, GRP-R21 테스트 범위) 고침. 보안 확인 6/6 구현됨.
- 2026-12-08: M8-T12 Step 1 끝(수락 기준 GRP-R22·R24·CHAT-R8, ADR-0039, 사람 확인 PR), Step 2 구현 전 보안 검토(★ 보완 8행, 사람 결정 없음). Step 3~5는 이 PR 머지 뒤 새 작업자가 이어 간다.
- 2026-12-09: M8-T12 Step 3~4 끝(방 이름 표·RPC·푸시 제목 트리거, 앱 제목 규칙·1대1 방 설정 이름 바꾸기). 결정 요청 2건(나간 방 표시 → B, 방 이름 화면 문구 → A에서 안내만 뺌).
- 2026-12-09: M8-T12 Step 5 끝. main(M8-T11) 병합, 생성 파일(`db-schema.md`·`database.types.ts`) 갱신, 보안 검토 순서 빈 커밋(검토 자체는 #304), PR 열기.

- 2026-12-08: M8-T11 Step 1 끝(CHL-R24·R25, GRP-R10·R13·R23 문구, ADR-0040). 수락 기준을 바꾸는 사람 확인 PR로 올림. 머지 뒤 다음 작업자가 Step 2부터 이어 간다.
- 2026-12-09: M8-T13 끝(챌린지 고치기 알림 저장을 [저장] 하나로 합침, #294). 리뷰 통과(치명·중요 없음), 보안 확인 2/2 구현됨. 로컬 전체 verify는 메모리 부족으로 생략, CI로 확인(조정자 지시).
- 2026-12-09: M8-T11 Step 2~5 끝(마이그레이션 `20261123000806_challenge_participation_limit.sql`: 참여 상한 트리거·나가기/내보내기 참여 정리 트리거·나간 멤버 남은 행 정리·`create_challenge`/`update_challenge` 날짜 확인, 테스트 `supabase/tests/challenge-participation-limit.test.ts` 17개, 앱 문구). 기존 DB 테스트 중 지난 종료일로 만들던 4개는 만들 때 시각을 종료일 전으로 맞추고, `helpers/fixtures` 기본 종료일을 2027-12-31로 늘림(실제 시각으로 만드는 테스트 27개가 2027-01-01부터 `challenge_end_in_past`에 걸리지 않게).
- 2026-12-09: M8-T11 리뷰·보안 확인 반영(나가기 정리 트리거에도 사람 단위 잠금, `CHL-R24: 여러 방 참여를 합쳐 센다`에 관리자 insert 거부·`proconfig`·실행 권한 단언, 끝난 챌린지 제목 고치기 단언). 보안 확인 8/8 구현됨. Task 11 끝.

## 알게 된 것
- 2026-12-09 M8-T11: 앱 `toEditPatch`는 종료일을 늘 함께 보낸다. 그래서 `update_challenge`의 `challenge_ended`는 종료일이 실제로 바뀔 때만 던진다(끝난 챌린지 제목 고치기는 그대로 됨).
- 2026-12-08 M8-T11: 나가기·내보내기는 참여 행을 지우지 않고 `left_at`만 채운다(`leave_challenge`도 멤버 여부를 보지 않음). 챌린지 탭은 지금 속한 방만 보여 줘서 나간 방 참여는 화면에서 취소할 수 없었다 → 나갈 때 끝나지 않은 참여를 지우기로 함. `records`는 `challenges`에만 외래키가 있어 참여를 지워도 기록은 남고 `my_records_page`는 멤버 여부와 상관없이 본인 기록을 돌려준다(`20261123000301_my_records.sql:3`).
- 2026-12-08 M8-T11: `update_challenge`(최신 `000402:72-90`)는 끝난 챌린지 종료일 늘리기를 막지 않고, `create_challenge`(`000004:238`)는 지난 종료일을 막지 않는다. Step 4에서 둘 다 고친다.
- 2026-12-03: 앱 알림 버튼 중 앱을 열지 않는 것([무시])은 앱이 완전히 꺼져 있을 때 JS가 깨어나지 않을 수 있다. 실기기에서 안 되면 "[무시]가 앱을 잠깐 연다"로 바꾸는 결정 요청을 올린다(동작 변경이라 작업자가 정하지 않음).
- 2026-12-03: 1대1 방은 그룹이라 Storage 경로(`<group_id>/...`)와 RLS가 그대로 맞는다. 일부 쪽지 답장도 1대1 방 경로에 둔다.
- 2026-12-05: Task 6 `notification.test.ts`가 재사용한다는 "찌르기에서 쓰던 판단"은 `src/lib/push/route.ts`의 `nudgeResponseRoute(actionIdentifier, d, canRecord)`다. Task 1이 찌르기 라우트를 지우므로, Task 6은 그 판단(기록할 수 있으면 촬영 화면, 아니면 챌린지 탭)을 git 기록에서 다시 가져오거나 Task 1에서 이름을 바꿔 남겨야 한다.
- 2026-12-05: 챌린지 알림 tick이 쓸 `push_outbox.category_id`와 `app.push_kick_defer`는 챙겨주기 마이그레이션(`000201`·`000203`)이 만들었다. Task 1이 지우면 안 된다(Task 1 Step 3에 적음).
- 2026-12-05 M8-T6: `nudgeResponseRoute`는 Task 1에서 지웠다. 챌린지 알림 [기록하기]의 "기록할 수 있으면 촬영 화면, 아니면 챌린지 탭" 판단은 `git show 20a6387:src/lib/push/route.ts`에서 가져온다. `usePushResponse`의 `canRecord` 옵션과 `planPushResponse`의 비동기 판정도 지웠다(지금 `planPushResponse`는 동기).
- 2026-12-05 M8-T6: `useCanRecordNow`(`src/features/challenge-tab/hooks.ts`)·`canRecordChallenge`(`card-state.ts`)·`PUSH_DEFAULT_ACTION`(`src/lib/push/route.ts`)은 지금 호출처가 없다. Task 6이 쓰지 않으면 지운다.
- 2026-12-05 M8-T2·M8-T5: `push_outbox.kind` check는 `20261123000801`에서 `('chat','activity','media_expiring','report')`로 다시 걸었다. 종류를 더하는 Task는 이 정의를 기준으로 다시 건다. `register_cron_jobs`의 최신 정의도 `20261123000801`(작업 6개, `return 6`)이다.
- 2026-12-05 M8-T2: `src/lib/database.types.ts`는 supabase CLI(Docker)가 없어 Task 1에서 손으로 지웠다(db-generated-sync 테스트 통과). 호스팅 DB 반영 뒤 다시 생성하면 맞춰진다.
- 2026-12-05 M8-T5·M8-T7: `push_allowed(p_user, p_kind)`는 security definer이고 public·anon·authenticated 실행을 회수했다. 챌린지 알림 tick은 `push_allowed(user, 'challenge_alarm')`, 쪽지·답장 푸시는 `'note'`·`'note_reply'`로 거른다(프로필 행이 없으면 true). 각 Task 보안 검토에서 확인한다.
- 2026-12-05 #224: `push_allowed`의 `activity`는 지금 true다. 활동 소식 끄기 계획(`2026-12-03-activity-mute.md`)이 `notify_activity` 칼럼과 분기를 더하고, `set_notify_settings`에 인자를 더할 때는 함수를 지우고 다시 만든다(인자 수가 바뀜). 앱 `useNotifySettings`의 patch 키도 함께 늘린다.
- 2026-12-05 M8-T2: `messages_after_insert_push` 최신 정의는 이제 `20261123000802_notify_settings.sql`이다. 채팅 푸시를 다시 고치는 Task는 이 정의를 바탕으로 한다.
- 2026-12-05 M8-T2: `src/lib/database.types.ts`는 이번에도 손으로 고쳤다(칼럼 3개, 함수 2개). 생성 타입은 RPC 인자를 null 불가로 적으므로 `saveNotifySettings`가 바뀌지 않은 칸의 null을 `as boolean`으로 넘긴다(주석 있음).

- 2026-12-05 M8-T4: `groups.name`은 1대1 방(`kind = 'direct'`)에서 null이다. 앱 `src/features/groups/parsers.ts`(`parseGroup`·`parseGroupList`)와 그룹 이름을 돌려주는 RPC(`my_challenge_cards`·`my_records_page` 등의 `group_name`)는 지금 문자열로 가정한다. 1대1 방이 생기면 그 화면이 깨지므로 Task 4가 `roomTitle`로 바꾼다(`groups.kind`도 함께 읽어야 함). 코드 리뷰가 찾은 곳: `src/features/groups/parsers.ts:4,12`(`name: z.string()`), `src/features/challenge-tab/parsers.ts:18`, `src/features/my-records/parsers.ts:19,41`(`group_name: z.string()`), `src/features/my-records/{types.ts,view.ts,day-detail.ts,pending.ts}`.
- 2026-12-05 M8-T4: `ensure_direct_room` 거절 이유는 `direct_blocked`(내가 차단함), `direct_not_shared_group`(같은 그룹에 없음 또는 상대가 나를 차단함, 구별하지 않음). 방장 기능·초대는 `direct_not_allowed`, 닫힌 방 기록은 `direct_closed`, 닫힌 방 메시지는 RLS 거부(42501). 앱 문구에 "차단"을 넣지 않는다(상대가 나를 차단한 경우와 구별되면 안 됨). `group_limit_reached` 문구(`src/features/groups/errors.ts`)는 이제 쓰이지 않는다. 새 거절 이유의 화면 문구는 스펙에 없으니 Task 4에서 결정 요청으로 정한다.
- 2026-12-05 M8-T3: 닫힌 1대1 방에서도 채팅 사진 Storage 업로드(`chat_images_insert`)와 챌린지 만들기는 막지 않았다. 사진 메시지가 거부되므로 올린 사진은 고아 파일이 된다(앱은 메시지 실패 때 올리지 않은 상태로 다루면 됨). 챌린지 만들기를 막을지는 스펙에 없어 손대지 않음.
- 2026-12-06 M8-T7·M8-T8·M8-T12: 1대1 방 앱 이름·함수는 `src/features/direct/`에 있다. `roomTitle(room)`(`room-title.ts`), `useDirectRoom(otherId)`, `useRoomTitles()`(group_id → 화면 이름 맵, 챌린지 탭·내 기록이 씀), `findDirectRoom`·`ensureDirectRoom`(`queries.ts`), `directErrorMessage`(`errors.ts`), `createFirstSender`(`first-send.ts`). 일부 쪽지가 1대1 방을 만들 때 앱 문구는 `directErrorMessage`를 쓴다. 나만 보는 방 이름(Task 12)은 `roomTitle`을 넓힌다.
- 2026-12-06 M8-T4: `group_name`(챌린지 탭·내 기록 RPC)은 1대1 방에서 null이고, 앱은 `src/lib/room-name.ts`로 `useRoomTitles()` 맵에서 채운다. "알림 꺼짐"은 내 멤버 행만 읽는다(`fetchMutedRoomIds`, `fetchChatMuted`).
- 2026-12-05 M8-T7: 닫힌 1대1 방(`direct_rooms.closed_at is not null`, 내부 함수 `is_closed_direct_room(gid)`)에는 쪽지·답장을 넣지 않아야 한다(GRP-R23). 일부 쪽지가 1대1 방을 만들 때는 `ensure_direct_room`을 그대로 써서 같은 그룹·차단 확인을 거친다.
- 2026-12-05 M8-T3: `messages_after_insert_push` 최신 정의는 이제 `20261123000803_direct_rooms.sql`이다(제목 `coalesce(그룹 이름, 닉네임)`). `accept_invite`·`create_group`·`create_invite`·`lock_group_as_owner` 최신 정의도 같은 파일이다. 한 사람이 나가거나 탈퇴하면 `group_members` 트리거가 `closed_at`을 채운다.
- 2026-12-06 M8-T6: 보안 검토(M8-T5)에서 넘김 — 푸시 data의 `runId`로 [무시]를 처리하는 대기열(`dismiss-queue.ts`)이 로그나 Sentry에 푸시 토큰을 남기지 않는지 Task 6 보안 검토에서 확인한다.
- 2026-12-06 M8-T6·M8-T9: 챌린지 알림 RPC는 `set_challenge_alarms(p_challenge_id, p_alarms jsonb, p_repeat_interval_min, p_repeat_count)`이고 `p_alarms`는 `[{ "weekdays": [1..7], "time": "HH:MM" }]`(빈 배열이면 모두 끔), 무시는 `dismiss_challenge_alarm(p_run_id)`(남의·없는·멈춘 회차는 오류 없이 아무것도 안 함). 끝난 챌린지는 `challenge_ended`, 겹침은 `alarm_overlap`로 거부한다.
- 2026-12-06 M8-T6: 챌린지 알림 푸시는 `push_outbox.kind = 'challenge_alarm'`, `category_id = 'challenge_alarm'`, 제목은 그룹 이름(1대1 방은 상대 닉네임), 본문 `'<제목>' 기록할 시간이에요`, data는 `{ kind: 'challenge_alarm', runId, challengeId, groupId }`(계획의 `type` 대신 `kind`, 아래 결정 기록).
- 2026-12-08 plan-cascade(#289): `push_outbox_kind_check`·`register_cron_jobs` 최신 정의는 이제 `20261123000804_challenge_alarms.sql`(kind 5개, cron 7개)이다. `messages.system_kind` check도 `000804`에서 다시 걸었다. `messages_after_insert_push`는 여전히 `000803`.
- 2026-12-06 M8-T9: `set_challenge_alarms`는 같은 설정을 다시 저장하면 아무것도 하지 않으므로 편집 화면이 저장할 때마다 불러도 안내 메시지가 쌓이지 않는다.
- 2026-12-08 M8-T8·M8-T9: `send_note(p_room_id, p_body, p_recipient_ids)` 오류 코드: `not_member`(보낸 사람이 현재 멤버 아님), `direct_closed`(닫힌 1대1 방), `invalid_recipients`(빈 목록·중복·본인·현재 멤버 아님, 1대1 방에서 상대가 아닌 사람), `invalid_note_body`(앞뒤 공백 지운 뒤 1~50자 밖). 글은 앞뒤 공백을 지워 저장한다. 1대1 방에서는 `p_recipient_ids`를 null로 보내면 된다.
- 2026-12-08 M8-T9: `submit_note_reply(p_note_id, p_client_id, p_video_path, p_memo, p_captured_at)` 오류 코드: `note_not_found`(받는 사람 아님), `note_already_replied`, `invalid_client_id`(다른 답장에 쓴 client_id), `invalid_media_path`, `invalid_captured_at`(쪽지보다 5분 넘게 앞이거나 지금보다 5분 넘게 뒤), `note_expired`(찍은 시각 > 만료 시각, 또는 찍은 지 24시간 넘게 지나 올림), `note_unavailable`(나감·닫힌 방·차단, 이유를 가르지 않음), `invalid_memo`(41자 이상). 메모는 앞뒤 공백을 지우고 비면 null. 같은 client_id 재시도는 같은 답장 메시지 id를 돌려준다(기한이 지나도).
- 2026-12-08 M8-T9: 답장 영상 경로는 `records` 버킷 `<roomId>/notes/<noteId>/<userId>-<clientId>.mp4`(uuid 소문자). Storage insert·update는 받는 사람 본인이고 답장 저장 전일 때만 된다. 답장을 저장한 뒤에는 같은 경로를 덮어쓸 수 없다. 썸네일 칸은 없다. 저장이 거부된 파일 정리는 후속 #295.
- 2026-12-08 M8-T8·M8-T9: 쪽지·답장 메시지는 `messages.type` `'note'`(본문 = 쪽지 글)·`'note_reply'`(본문 null)와 `messages.note_id`로 쪽지를 가리킨다. 받는 사람별 상태는 `note_recipients`(`replied_at`, `video_path`, `memo`, `captured_at`)와 `notes.expires_at`으로 그린다. 신고로 숨긴 답장은 그 사람에게 `note_recipients` 행째 보이지 않는다. 푸시 data는 `{ kind: 'note', noteId, roomId }`·`{ kind: 'note_reply', noteId, roomId }`(`pushDataSchema`에 더해야 함), 전체 쪽지 답장의 다른 멤버 푸시는 `{ kind: 'chat', groupId }`.
- 2026-12-08 M8-T8·M8-T9: `src/lib/database.types.ts`는 손으로 고쳤다. 생성 타입이 `send_note.p_recipient_ids`·`submit_note_reply.p_memo`를 null 불가로 적으므로 "전체"·메모 없음은 null을 캐스팅해 넘긴다(M8-T2 `saveNotifySettings`와 같은 방식).
- 2026-12-08 M8-T7: 보내기 제한 "답 기다리는 쪽지"는 수락 기준 문구 그대로 답할 수 없게 된 쪽지(받는 사람이 나감·닫힌 방)도 만료 전까지 센다.
- 2026-12-08 M8-T9(보안 검토 M8-T8에서 넘김): 푸시 `note`로 여는 `/(modals)/note-reply/<noteId>`는 받는 사람이 아니거나, 기한이 지났거나, 보낸 사람을 차단했으면 촬영 화면을 열지 않고 방으로 보낸다(찍은 뒤 거부되는 흐름을 피함, 판정은 DB). note_reply 영상 서명 URL은 로그·Sentry에 남기지 않는다.
- 2026-12-08 M8-T9: 쪽지 푸시·[답장하기]는 `/(modals)/note-reply/<noteId>?roomId=<roomId>`로 간다(`src/lib/push/route.ts`, `src/features/notes/routes.ts` `noteReplyRoute`). 이 화면은 Task 9가 만든다. 그 전에는 없는 경로라 Task 9 머지 전 출시하지 않는다. 답할 수 없으면 `roomId` 방으로 보낸다.
- 2026-12-08 M8-T9: 쪽지 상세는 `useNoteDetails`(`src/features/notes/hooks.ts`)가 보이는 note id 묶음과 note_reply 메시지 id 묶음을 쿼리 키로 읽는다(답장 메시지가 Realtime으로 오면 다시 읽음, 폴링 없음). 답장 영상 표시는 `NoteReplyMessage`(서명 URL, `records` 버킷)가 이미 한다. 만료 표시는 `note-clock.ts`(가장 가까운 만료 시각에 한 번 다시 그림).
- 2026-12-08 M8-T9: 쪽지 문구는 `src/features/notes/strings.ts` 한 곳. note_reply를 채팅 답장으로 인용하면 인용 줄이 빈칸(#298, 문구 결정 필요).
- 2026-12-08 M8-T8: 보고 있는 방의 푸시 숨김은 기존대로 chat·activity만이라 note·note_reply 푸시는 그 방을 보고 있어도 뜬다(테스트로 고정).
- 2026-12-09 M8-T12: 1대1 방 푸시 제목은 `push_outbox` BEFORE INSERT 트리거 `push_outbox_room_title`(`20261123000807_direct_room_names.sql`)이 받는 사람 기준으로 바꾼다. 앞으로 푸시 함수를 다시 정의하는 Task는 제목을 지금처럼 넣기만 하면 된다(kind가 `chat`·`activity`·`challenge_alarm`·`note`·`note_reply`이고 `group_id`가 있어야 바뀐다). 새 kind가 방 이름을 제목으로 쓰면 이 트리거의 kind 목록에 더한다.
- 2026-12-09 M8-T12: 앱은 `directRoomTitle(room, info)`(`src/features/direct/room-title.ts`)로 화면 이름을 만든다. `DirectRoomInfo.myName`은 `fetchDirectRooms`가 `direct_room_names`(본인 행)에서 채운다. 저장은 `useSetDirectRoomName(groupId)`, 성공하면 `directKeys.roomsAll`을 다시 읽는다.
- 2026-12-09 M8-T12: 1대1 방에는 두 사람뿐이라 "전체 쪽지 답장의 chat 푸시"(보낸 사람·답한 사람 제외)는 생기지 않는다. 트리거가 `chat`도 다루므로 따로 테스트하지 않았다.
- 2026-12-09 M8-T14: `20261123000807_direct_room_names.sql`(M8-T12)도 호스팅 DB에 반영하고 타입을 다시 만들어야 한다(게이트 #306은 801~805만 적음). `database.types.ts`의 `direct_room_names`·`set_direct_room_name`·`direct_room_name_for`는 Docker가 없어 생성기 형식대로 손으로 넣었다.
- 2026-12-09 M8-T13: 챌린지 고치기 [저장] 판단은 `src/features/challenge-alarms/edit-save.ts`의 `planAlarmSave(initial, value)`(바뀜·안 바뀜·검증 실패)와 `saveChallengeAndAlarms(plan, { saveChallenge, saveAlarms })`다. 알림이 그대로면 `set_challenge_alarms`를 부르지 않는다(부르면 진행 중 회차가 멈추고 채팅 안내가 남음). 알림 순서만 바꾼 것도 바뀐 것으로 본다. `alarmStrings`의 `save`·`saving`·`saveLabel`은 지웠다.
- 2026-12-09 M8-T13: `npm run verify`의 `scripts/lint-rules.test.ts`가 `src/features/zz-lint-*`·`src/lib/zz-lint` 임시 폴더를 남길 수 있다(추적 안 됨, 커밋하지 않음).

## 결정 기록
- 2026-12-03: 설계 문서 7-1장의 내 판단(기한은 찍은 시각, 알림은 owner도 바꿈, [무시] 오프라인 대기열, 1대1 방 재개설, 쪽지는 안 읽은 수에 셈)은 PR에서 사람이 확인한다.
- 2026-12-03: 단계 번호 M8은 #223(M7 예상) 다음으로 정함. 조정자가 바꿀 수 있다.
- 2026-12-05 plan-cascade(#226, #227, #273): Task 1 Files를 실제 코드에 맞게 채움(`app/group/[id]/care/`, `src/features/social/nudge*`·`NudgeButton*`·`use-nudge*`, `src/lib/push/index.ts`·테스트, `app/_layout.tsx`, `app/group/[id]/index.tsx`, `app/challenge/[id]/index.tsx`, `supabase/functions/_shared/expo.ts`, `supabase/tests/{nudges,group-admin,reports,media-retention}.test.ts`). 근거: `grep -rlin "care\|nudge" src app supabase/functions supabase/tests`.
- 2026-12-05 plan-cascade(#273): Task 1의 함수 이름 `delete_account`를 실제 이름 `delete_account_data`로 고치고, 최신 정의 위치(`20261123000703_drop_comments.sql`, `register_cron_jobs`·kind check는 `20261123000414_reports.sql`)와 남길 공용 칼럼·함수를 Step 3에 적음. 근거: `supabase/migrations/20261123000703_drop_comments.sql:123,163-192`, `20261123000414_reports.sql:255-257,527-541`.
- 2026-12-05 plan-cascade(#233, #259, #260): Task 9 Consumes에 M7 넘기는 이름을 적음. 근거: `2026-12-03-setlog-recording.md` "다음 단계에 넘기는 것", `src/features/reel/caption.ts:46`. M7 계획은 03-chat·08-social·용어집을 M8도 고친다고 적었으므로 M8에서 그 문서를 고칠 때 먼저 머지된 M7 문구를 남긴다.
- 2026-12-05 plan-cascade(#231): Task 1 Step 7에 넣음.
- 2026-12-05 plan-cascade(#252): Task 9 Step 6에 넣음.
- 2026-12-05 plan-cascade(in): 그 밖의 PR(#221, #228, #229, #232, #236, #240, #242, #243, #244, #251, #263, #264, #265, #266, #268, #270, #272, #274, #275, #276)은 Task 2~9의 파일 경로·이름을 바꾸지 않음(`app/(modals)/settings.tsx`, `src/features/chat/{NotificationsOffBanner,Composer,MessageList,MessageBubble}.tsx`, `src/features/records/{upload-queue-instance,jobs-store}.ts`, `app/(modals)/challenge-new`·`challenge-edit` 있음 확인).
- 2026-12-05 M8-T1: `docs/specs/07-care/design.md`는 지우지 않고 없앰 표시를 둔다(이미 표시돼 있었음). `push_outbox`의 `nudge`·`care_*` 행은 check 전에 지운다(ADR-0033 "데이터는 옮기지 않고 지운다").
- 2026-12-05 M8-T1: 채팅 `notificationsOff` 문구를 `알림이 꺼져 있어요. 알림을 받으려면 켜 주세요`로 바꿈(CHAT-R10 문구 그대로, Task 4 Files에도 있던 변경). `muteHint`의 "챙겨주기와 찌르기 알림은 계속 와요."와 계정 삭제 안내의 "보내고 받은 챙겨주기"는 기능을 없애며 지움.
- 2026-12-05 plan-cascade(in, M8-T2): 새로 머지된 PR은 #280(M8-T1)뿐이고 인계 기록에 이미 반영됨. 열린 `fix-in:M8` 이슈는 #252뿐이며 Task 9 Step 6에 있음. Task 2에 바꿀 것 없음.
- 2026-12-05 M8-T2: `set_notify_settings`의 null 인자는 "그대로 둠"으로 했다(앱이 바꾼 칸만 보내 다른 기기에서 바꾼 칸을 덮어쓰지 않게). 계획 결함 범위(인터페이스 세부).
- 2026-12-05 M8-T2: 스펙에 없는 문구를 만들지 않으려고 스위치 설명(hint)은 넣지 않았다. 저장 실패 안내는 큰 글씨와 같은 '저장하지 못했어요. 잠시 뒤에 다시 해 주세요.', 설정 화면 묶음 제목은 용어집 용어 '알림 설정'.
- 2026-12-05 M8-T2: 계획 Files에 없던 `src/features/notify-settings/queryKeys.ts`를 더함(conventions "queryKeys.ts 한곳").
- 2026-12-05 plan-cascade(in, M8-T3): 새로 머지된 PR은 #280(M8-T1)·#281(M8-T2)이고 인계 기록에 이미 반영됨. Task 3의 마이그레이션 번호 `000803`은 비어 있고(`000801`·`000802` 사용), Task 3이 쓰는 이름을 두 PR이 바꾸지 않음. 열린 `fix-in:M8` 이슈는 #252뿐(Task 9 Step 6).

- 2026-12-05 결정(M8-1대1 방 차단 사실 노출, 조정자 A): 상대가 나를 차단했으면 `ensure_direct_room`은 `direct_not_shared_group`, 내가 차단했으면 `direct_blocked`. 테스트 `SOC-R12: 나를 차단한 사람과 1대1 방이 안 될 때 거절 이유가 같은 그룹에 없을 때와 같다`.
- 2026-12-05 결정(M8-1대1 방 알림 제목, 조정자 A): 1대1 방 채팅·활동 소식 푸시 제목은 보낸(기록한) 사람 닉네임(GRP-R24에서 나옴). 테스트 `CHAT-R8: 1대1 방 알림 제목은 보낸 사람 닉네임이다`.
- 2026-12-05 M8-T3: GRP-R23 "기록을 보내지 못하게"를 지키려고 닫힌 1대1 방의 `records` insert를 트리거(`records_direct_closed`, `direct_closed`)로 막음(계획 Step 3은 메시지 정책만 적었음). 챌린지 만들기·참여는 수락 기준에 없어 막지 않음.
- 2026-12-05 M8-T3: 탈퇴(`delete_account_data`가 멤버 행을 지움)도 나가기처럼 1대1 방을 닫는다(같은 트리거). `direct_rooms` 사용자 참조는 `on delete set null`이라 방 행은 닫힌 채 남는다. 방 행이 없는 1대1 방도 닫힌 것으로 본다.
- 2026-12-05 M8-T3: 같은 쌍의 열린 방이 이미 있으면 `ensure_direct_room`은 같은 그룹·차단 확인 없이 그 방을 돌려준다(GRP-R22 "함께 있던 그룹을 나가도 남는다", GRP-R21 확인은 "새로 만들 때만"). 자기 자신이면 `direct_not_shared_group`.
- 2026-12-06 plan-cascade(#282): M8-T3은 Task 5가 쓸 이름(`challenge_alarms`, `challenge_alarm_runs`, `challenges.alarm_repeat_*`, 마이그레이션 `000804`, `push_outbox` kind `challenge_alarm`)을 만들지 않았다(`000803`은 1대1 방만). `push_outbox_kind_check`·`register_cron_jobs`도 다시 만들지 않아 최신 정의는 여전히 `20261123000801`. `messages_after_insert_push` 최신 정의가 `20261123000803`으로 옮겨 감. Task 5 Interfaces·Step 3에 기준 정의 위치를 적음. 근거: `git show --stat 7fc31b2`, `supabase/migrations/20261123000803_direct_rooms.sql:412`.
- 2026-12-06 plan-cascade(#271): M7-T2(가로 촬영 화면, `src/features/records/camera*`)는 DB를 바꾸지 않아 Task 5에 영향 없음. Task 9가 쓰는 촬영 화면은 M7 계획 인계 기록 기준 그대로. 근거: `gh pr view 271` 파일 목록.
- 2026-12-06 plan-cascade(in, M8-T5): Task 5 Consumes의 "기록 제한 판단 함수"는 따로 없고 `records_before_insert`(`20261123000005_records.sql:164-194`) 안에 있음을 적고 helper를 만들도록 바꿈. `messages.system_kind` check(`20261123000003_groups.sql:59`)에 `alarm_changed`가 없어 Step 3에 추가를 적음.
- 2026-12-06 plan-cascade(#283): Task 3 Step 1 문구를 결정대로 고침(반영하지 않은 제안에 "이미 고쳐짐").
- 2026-12-06 plan-cascade(#284): Task 4 Step 6에 넣음.
- 2026-12-06 plan-cascade(#285, #286): 넣지 않음. 수락 기준 변경 PR이 먼저(반영하지 않은 제안과 이유).
- 2026-12-06 M8-T5: 푸시 data의 종류 키는 계획의 `type`이 아니라 `kind`로 했다. 기존 DB 푸시(chat·activity)와 앱 `src/lib/push/payload.ts`의 `pushDataSchema`가 모두 `kind`로 가른다(계획 결함 범위, 이름).
- 2026-12-06 M8-T5: 처음 정할 때 안내 메시지 기준은 조정자 결정 B — 만든 사람 말고 그룹 현재 멤버인 참여자가 없을 때만 안내를 뺀다(챌린지 만들기 직후 호출 포함). 테스트 `CHL-R23: 참여자 있는 챌린지에 처음 알림을 넣으면 안내 메시지 1건`, `CHL-R23: 만든 사람만 참여한 챌린지는 안내 메시지 없음`.
- 2026-12-06 M8-T5: 리뷰 반영 — (1) 다시 알림 차례에 하루(새벽 4시)가 바뀌었으면 보내지 않고 `done`(지난 하루를 재촉하지 않음), (2) cron이 늦게 돌아도 최근 5분(지금-4분~지금) 안의 알림은 한 번 보낸다(그 분 기준 요일·`day_key`, 알림 시각 뒤에 넣은 알림은 제외), (3) 같은 설정을 다시 저장하면 회차 멈춤·안내 메시지 없음(CHL-R23 '바꾸면'), (4) `at_time < '24:00'`. 구현 견고성 범위로 판단하고 테스트를 더했다.
- 2026-12-06 plan-cascade(#282): M8-T3 PR의 달라진 점(차단 거절 이유, 1대1 방 알림 제목, 닫힌 방 기록 트리거, `group_members` 트리거로 닫기, `on delete set null`, 앱 그룹 이름 문자열 가정)은 이미 알게 된 것·결정 기록에 있음. Task 4의 Consumes 이름(`find_direct_room`·`ensure_direct_room`)은 코드와 같음. 근거: `supabase/migrations/20261123000803_direct_rooms.sql`.
- 2026-12-06 plan-cascade(#271, #287): M7-T2 가로 촬영 화면이 머지됨. Task 9가 쓰는 `topText` prop은 `src/features/records/camera.tsx:48`·`camera-controls.tsx:28`에 있음(이름 그대로). M7-T4·T5(합치기·새김 연결)는 아직이라 Task 9의 `**Depends on:** M7`는 그대로 둠. #287은 문서만.
- 2026-12-06 plan-cascade(#283): Task 3 Step 1 차단 테스트 설명을 결정대로 고침(내가 차단 `direct_blocked`, 상대가 차단 `direct_not_shared_group`).
- 2026-12-06 plan-cascade(#285): Task 11(새 Task)에 넣음. 수락 기준 추가가 먼저라 Step 1을 사람 확인 PR로 둠.
- 2026-12-06 plan-cascade(#286): Task 12(새 Task, Task 4 뒤)에 넣음. 수락 기준 변경이 먼저라 Step 1을 사람 확인 PR로 둠. Task 10 `**Depends on:**`에 T11·T12를 더함.
- 2026-12-06 plan-cascade(in, M8-T4): 위 PR 3건·이슈 4건 반영. #252는 그대로 Task 9 Step 6.
- 2026-12-06 M8-T4: 1대1 방 안내 문구는 스펙에 없어 결정 요청(M8-1대1방-안내문구, M8-1대1방-나가기확인문구)을 보냈고 답이 오기 전까지 권장안으로 진행했다: 열 수 없음(`direct_blocked`·`direct_not_shared_group`) `지금은 1대1 채팅을 시작할 수 없어요`, 닫힌 방 `상대가 나가서 더 보낼 수 없어요`, `direct_not_allowed` `1대1 채팅에서는 할 수 없어요`. 문구는 `src/features/direct/strings.ts` 한 곳. 나가기 확인 창은 아직 그룹 문구(답에 따라 바꿈).
- 2026-12-07 결정(M8-1대1방-안내문구, 조정자 A): 위 세 문구로 확정.
- 2026-12-07 결정(M8-1대1방-나가기확인문구, 조정자): 그룹·1대1 방 공통. 다른 멤버가 남아 있으면 지금 그룹 문구 그대로, 내가 마지막 멤버면(상대가 이미 나갔거나 탈퇴한 1대1 방 포함) 제목은 그대로 본문만 `나가면 이 대화와 기록이 모두 지워져요.`(GRP-R10, GRP-R23). 판정은 `src/features/groups/leave-confirm.ts`의 `isLastMember`(나가지 않은 멤버가 나 하나).
- 2026-12-06 M8-T4: 1대1 방 열기 진입은 그룹 정보 모달의 멤버 행 "1대1 채팅" 버튼만 만들었다(GRP-R21 "그룹 채팅이나 멤버 목록에서" 중 멤버 목록). 빈 방 화면은 `app/direct/[userId].tsx`, 첫 보내기 때 `ensure_direct_room` 뒤 보내고 그 방으로 replace(`createFirstSender`, 메시지 id는 글 하나에 하나, 23505는 성공).
- 2026-12-06 M8-T4: 1대1 방 설정은 채팅 알림 끄기와 나가기만 보인다(`roomSettingsSections`). 멤버 목록을 숨겨 설정 화면에서 상대 신고·차단은 안 되고 채팅 메시지 길게 누르기 메뉴로 한다.
- 2026-12-06 M8-T4: 보안 검토 "다음 단계로 넘길 것"(같은 방 멤버가 서로의 `chat_muted`를 DB에서 읽을 수 있음)은 후속 #288(fix-in none).
- 2026-12-07 main 병합(M8-T4): M8-T4 브랜치 plan-cascade가 #285·#286을 Task 11·12로 넣었고(각 Step 1이 수락 기준을 바꾸는 사람 확인 PR, 그 전에는 시작하지 않음) Task 10이 이 둘에 의존한다. M8-T5의 "plan-cascade(#285, #286): 넣지 않음"은 이 줄로 대신한다.
- 2026-12-07 plan-cascade(#289): Task 6 Consumes에 실제 RPC 시그니처·위치, 푸시 data 키 `kind`, `record_limit_full`이 앱에서 못 부르는 helper임을 적음. 그 밖의 이름은 인계 기록(알게 된 것·결정 기록 2026-12-06)에 이미 있음. 근거: PR #289 본문, `supabase/migrations/20261123000804_challenge_alarms.sql:127,163,244,379`.
- 2026-12-07 plan-cascade(#287): M7 계획 문서만 고친 PR이라 M8에 바꿀 것 없음. 근거: `gh pr view 287` 파일 목록.
- 2026-12-07 plan-cascade(#291): Task 6 Step 6에 넣음.
- 2026-12-07 M8-T10: 챌린지 알림 카테고리 `challenge_alarm`(버튼 `record` 앱 열기, `dismiss` 앱 열지 않음)은 `app/_layout.tsx`가 `configureNotifications`에 넘겨 등록한다. 응답 처리는 `src/features/challenge-alarms/use-alarm-notifications.ts`(옛 챙겨주기 패턴), `src/lib/push`의 `planPushResponse`는 `challenge_alarm` data에 null을 돌려줘 두 번 이동하지 않는다. 앱이 꺼진 상태에서 [무시] 응답이 JS에 닿는지는 코드로 확인할 수 없어 Task 10 Step 2(#278)에서 본다. 못 닿으면 다시 알림이 더 오는 정도다.
- 2026-12-07 M8-T10: 무시 대기열(`dismiss-queue.ts`)은 SecureStore에 runId만, 사용자별로 나누지 않는다. 계정을 바꾸면 이전 계정의 못 보낸 무시는 서버에서 아무 일 없이 빠진다(보안 문제 아님).
- 2026-12-07 M8-T6: `useCanRecordNow`·`canRecordChallenge`·`PUSH_DEFAULT_ACTION`은 챌린지 알림 [기록하기]·본문 탭 판단에 다시 쓴다(지우지 않음).
- 2026-12-07 M8-T6: 화면 세부(구현 판단, 조정자 확인 요청) — 만들기 화면은 알림을 4단계(기록 제한) 안 선택 절로 두고, 챌린지를 만든 뒤 알림 저장이 실패하면 상세로 가며 "챌린지는 만들었어요. 알림은 저장하지 못했으니 챌린지 고치기에서 다시 정해 주세요." 토스트. 수정 화면은 기존 [저장]과 따로 [알림 저장], 끝난 챌린지에는 알림 절을 숨김(CHL-R23 "시작 전이나 진행 중"). 시각은 시·분 숫자 입력(새 의존성 없음). 알림이 0개면 다시 알림도 끔. [무시]를 누르면 그 알림을 알림 목록에서 치운다. 문구는 `src/features/challenge-alarms/strings.ts`.
- 2026-12-08 plan-cascade(#289): Task 7 Consumes에 기준 정의 위치를 적음(`push_outbox_kind_check`·`register_cron_jobs`·`messages.system_kind`는 `000804`, `messages_after_insert_push`는 `000803`, `push_allowed`는 `000802`, `delete_account_data`는 `000801`), Step 3에도 적고, `**Depends on:**`에 M8-T5를 더함(kind check를 `000804` 위에 다시 걸므로). 푸시 data 종류 키를 `type`에서 `kind`로 바꿈(M8-T5 결정, NOTE 수락 기준에 키 이름 없음). 근거: `git diff --stat e472f57 70778bf`, `supabase/migrations/20261123000804_challenge_alarms.sql:112-120,538-560`.
- 2026-12-08 plan-cascade(#287): M7-T2 계획 문서만 바꿈(코드 변경 없음). M8에 영향 없음. 근거: `git diff --stat e472f57^1 e472f57`.
- 2026-12-08 plan-cascade(#294): Task 13에 넣음(main 병합 때 #285·#286이 Task 11·12를 먼저 써서 번호만 옮김).
- 2026-12-08 plan-cascade(#291): M8-T6(PR #292)이 Task 6 Step 6으로 처리함. M8-T7은 넣지 않음.
- 2026-12-08 plan-cascade(in, M8-T7): 열린 `fix-in:M8` 이슈 #252(Task 9 Step 6), #284(Task 4), #285·#286(수락 기준 변경 대기)은 기존 처리 그대로. 게이트 #277·#278·#279는 열려 있어 `남음` 유지.
- 2026-12-08 plan-cascade(#297): Task 8 Consumes에 실제 `send_note` 위치·결과 키(`user_id`)·오류 메시지, `chat_messages` 뷰의 `note_id`·`is_blocked_sender`, 앱 채팅 조회 enum이 note를 아직 못 받는 함정을 적고 Files에 `src/features/chat/queries.ts`·`message-cache.ts`·`ChatRoom.tsx`를 더함. 근거: `supabase/migrations/20261123000805_notes.sql:72-82,188,307`, `src/features/chat/queries.ts:18,28`.
- 2026-12-08 plan-cascade(#290): Task 8 Consumes에 `useDirectRoom` 실제 시그니처와 빈 방 화면(`app/direct/[userId].tsx`, 열기만으로 방을 만들지 않음) 주의를 적음. 근거: `src/features/direct/hooks.ts:20`, `index.ts:8`, PR #290 "계획 대비 달라진 점".
- 2026-12-08 plan-cascade(#292): M8-T6(챌린지 알림 앱)은 Task 8의 파일·이름과 겹치지 않음(`src/lib/push/payload.ts`에 `challenge_alarm`을 넣지 않고 `src/features/challenge-alarms`가 처리). #291·#294 처리는 이미 기록됨. 근거: `src/lib/push/payload.ts:5`.
- 2026-12-08 plan-cascade(in, M8-T8): 열린 `fix-in:M8` 이슈 #252(Task 9 Step 6), #285·#286(Task 11·12), #294(Task 13)는 기존 처리 그대로. 게이트 #277·#278·#279는 열려 있어 `남음` 유지.
- 2026-12-08 M8-T7: 보낸 사람이 받는 사람을 차단한 경우도 받는 사람이 차단한 경우처럼 쪽지를 만들지 않고 `sent`에 넣는다(NOTE-R7에 따라 어차피 답할 수 없음). 차단 사실 노출 방식은 결정 요청(M8-쪽지 차단 숨김)으로 올림.
- 2026-12-08 결정 M8-쪽지 차단 숨김: C(채팅 차단처럼). 받는 사람이 보낸 사람을 차단했으면 쪽지를 평소처럼 만들고 보내기 제한에도 세며, 차단한 사람에게는 접어 보이고 푸시·답장은 없다. 보낸 사람이 차단했거나 일부 쪽지에서 열린 1대1 방이 없어 방을 만들 수 없으면 지금처럼 만들지 않는다. NOTE-R12·SOC-R6 문구를 바꾸고 [ADR-0038](../../design-docs/decisions/ADR-0038-note-block-like-chat.md)을 남김(수락 기준 변경, 사람 확인). 접힌 쪽지 표시는 Task 8 Step 1에 넣음.
- 2026-12-08 M8-T7: 전체 쪽지 답장이 다른 멤버에게 가는 채팅 푸시 본문은 새 문구를 만들지 않고 수락 기준 문구 `<답한 사람>님이 답장했어요`를 그대로 쓴다. 제목은 그룹 이름(1대1 방은 닉네임).
- 2026-12-08 M8-T7: 찍은 시각은 쪽지 만든 시각 - 5분 ~ 지금 + 5분만 받는다(기기 시계 오차, REC-R13과 같은 폭). 계획 결함 범위(인터페이스 세부).
- 2026-12-08 M8-T7: 탈퇴 정리 — 보낸 쪽지를 지우면 그 쪽지에 달린 다른 사람의 답장 메시지·영상도 함께 지운다(쪽지 행 cascade, 영상은 정리 예약). 내가 찍은 답장은 답장 메시지·받는 사람 행을 지운다(활동 소식을 기록과 함께 지우는 것과 같은 방식).
- 2026-12-08 M8-T7: 계획 Files의 `account-deletion.test.ts` 수정 대신 탈퇴 단언을 `notes.test.ts`(`SOC-R13: …` 두 건)에 두었다. 계획 결함 범위(파일).
- 2026-12-08 plan-cascade(in, M8-T11): #290(M8-T4)·#292(M8-T6)·#297(M8-T7)의 결과는 인계 기록에 이미 있어 헤더에만 적음. 새 `fix-in:M8` 이슈 #298은 Task 9 Step 7, #299는 Task 14(호스팅 반영 게이트 `M8-T14-S1`)로 넣음. #252·#285·#286·#294는 기존 처리 그대로, 게이트 #277~#279는 열려 있어 `남음` 유지. Task 11의 마이그레이션 번호 `000806`은 아직 비어 있고(801~805 사용) 세 PR이 Task 11이 쓰는 이름을 바꾸지 않아 Task 11에 바꿀 것 없음.

- 2026-12-08 결정 "M8-챌린지 5개 상한 세부"(M8-T11): (1) 방을 나가거나 내보내지면(1대1 방 포함) 그 방의 끝나지 않은 챌린지 참여도 끝내고, 끝난 참여·기록은 남기며, 다시 들어와도 돌아오지 않는다. 상한은 지금 남아 있는 끝나지 않은 참여만 센다. (2) 지난 종료일로 만들기·끝난 챌린지 기간 늘리기를 막는다("끝난 챌린지는 기간을 늘릴 수 없어요"). 나가기·내보내기 확인 문구 확정. 지난 종료일 문구 "끝나는 날은 오늘이나 그 뒤로 정해 주세요"는 작업자 제안(Step 1 PR에서 사람 확인). ADR-0040.
- 2026-12-08 plan-cascade(in, M8-T8)는 위 줄 그대로. 결정 M8-쪽지 화면 문구: A(권장안) — [쪽지] 버튼, `쪽지 보내기`, `짧게 물어보세요(50자까지)`, `쪽지는 50자까지 쓸 수 있어요`, 받는 사람 [전체]·멤버 이름, 못 보낸 사람 안내(답하지 않은 쪽지 / 오늘 보낼 수 있는 쪽지를 다 보냄), `OO님의 답장`. 사람 확인 완료(조정자 답, 2026-12-08). 못 보낸 사람 안내는 skipped(pending·daily_limit)에만 뜨고 차단은 sent로 돌아와 드러나지 않음(ADR-0038).
- 2026-12-08 M8-T8: 스펙에 없던 보내기 실패 문구 `쪽지를 보내지 못했어요. 다시 시도해 주세요`와 답장 영상 재생 레이블 `답장 영상 재생`은 같은 결정의 말투로 더함. 빈 1대1 방에서 방을 만들지 못하면 1대1 방 중립 문구(`directErrorMessage`)를 쓴다.
- 2026-12-08 M8-T8: 계획은 차단 접힘 테스트를 `NoteMessage.test.tsx`에 두었으나 접기는 목록이 하므로 `MessageList.test.tsx`에 둠(계획 결함 범위, 파일). 쪽지 보낸 사람을 내가 차단했으면 다른 사람의 답장 메시지에서도 원래 쪽지 글을 숨긴다(SOC-R12 같은 규칙).
- 2026-12-08 plan-cascade(in, M8-T12): 새 머지 PR은 #303(M8-T8)뿐. Task 12 Interfaces에 1대1 방 푸시 제목을 정하는 곳(`send_note`·`submit_note_reply` `000805`, `challenge_alarm_push` `000804`)을 더하고 Files의 설정 화면을 실제 파일 `app/(modals)/group-info/[id].tsx`로, `hooks.ts`(`useRoomTitles`)·`queries.ts`를 더함. Step 3 알림 제목 테스트를 푸시 종류마다로 적음. #303은 Task 12 파일을 바꾸지 않음(`git show --stat 3cbcd39`). 마이그레이션 `000806`(Task 11)·`000807`(Task 12)은 비어 있음. 열린 `fix-in:M8` #252(Task 9 Step 6), #285(Task 11), #286(Task 12), #294(Task 13)는 기존 처리 그대로, #298·#299는 반영하지 않은 제안에 이미 있음. 게이트 #277·#278·#279는 열려 있어 `남음` 유지. 근거: `supabase/migrations/20261123000805_notes.sql:342-344,461-475`, `20261123000804_challenge_alarms.sql:210-222`.
- 2026-12-08 plan-cascade(in, M8-T12 구현): 새 머지 PR은 #302(M9-T1)·#304(M8-T12 Step 1·2). #302가 `20261123000901_activity_mute.sql`에서 `messages_after_insert_push`(:112, 활동 소식 분기를 `activity_muted`·`push_allowed(..,'activity')`로)와 `push_allowed`(:50)를 다시 정의하고 `group_members.activity_muted`·`profiles.notify_activity`를 더함. 그래서 Task 12 마이그레이션을 `000807`에서 `000902`로 바꿈(`000807`이면 파일 순서상 `000901`이 뒤에 돌아 방 이름 제목을 덮음), Interfaces의 최신 정의를 `000901`로 고치고 이어받을 조건을 적음, 보안 검토 표 경로도 같이 고침. `send_note`·`submit_note_reply`(000805)·`challenge_alarm_push`(000804)는 #302가 바꾸지 않음. #304는 ADR-0039·GRP-R22·R24·CHAT-R8 문구와 이 계획 Step 1·2만 바꿈 → Files의 ADR 이름을 `ADR-0039`로. 열린 `fix-in:M8`(#252·#285·#286·#294·#298·#299)은 바뀐 것 없어 기존 처리 그대로. 근거: `git show --stat 3b801b3`·`642c292`, `supabase/migrations/20261123000901_activity_mute.sql:50,112`.
- 2026-12-08 M8-T12: 수락 기준 문구로 정한 것(사람 확인 PR에서 확정): 방 이름 1~20자는 앞뒤 공백을 뺀 길이, 이름을 지우면 다시 상대 이름, 1대1 방을 이름으로 보여 주는 다른 화면(챌린지 탭·내 기록)도 같은 규칙. 이름 칸은 Step 4에서 정한다(본인만 읽고 씀).
- 2026-12-08 M8-T12: 1대1 방에서 방 이름(또는 닉네임)을 푸시 제목으로 쓰는 곳은 채팅·활동 소식(`messages_after_insert_push`, 000803), 쪽지·쪽지 답장·그 답장의 채팅 푸시(`send_note`·`submit_note_reply`, 000805), 챌린지 알림(`challenge_alarm_push`, 000804) 여섯 종류다. GRP-R24는 이 모두를 받는 사람의 방 이름으로 바꾸라고 적었다(ADR-0039). 방 이름 칸은 `groups.name`이 아니라 참여자별 칸(1대1 방에서 `groups.name`은 계속 null).
- 2026-12-09 M8-T12: 푸시 함수 네 개를 다시 정의하지 않고 `push_outbox` 트리거로 제목을 바꿨다(계획 Interfaces·보안 검토 표는 "다시 정의"). `000901`(M9-T1)이 `messages_after_insert_push`를 다시 정의해 `000807`에서 다시 정의하면 덮이고, `000902`는 M9 번호 구간이라서다. 같은 결과(받는 사람 기준 제목)이고 ADR-0039 구현 메모에 적음. plan-cascade(in)가 `000902`로 바꾼 경로를 `000807`로 되돌림. 보안 검토 테스트 이름 `다시 정의한 푸시 함수는…`을 `푸시 제목 트리거·helper·RPC는…`로 고침.
- 2026-12-09 M8-T12: 결정 M8-1대1방이름-나간방표시 → B(조정자): 상대가 나갔거나 탈퇴하면 내 방 이름을 숨기고 "<상대 이름> (나감)"·"탈퇴한 사용자". GRP-R24에 한 줄 보충(수락 기준 변경, 사람 확인 PR).
- 2026-12-09 M8-T12: 결정 M8-1대1방이름-문구 → A에서 안내만 뺌(조정자): 줄 제목 `방 이름`, 저장 `저장`(저장 중 `저장하고 있어요…`), 21자 이상 `방 이름은 1~20자로 정해 주세요`, 접근성 label `방 이름 바꾸기`. 안내 문구는 어디에도 두지 않고, 이름이 없으면 설정 줄 subtitle은 비운다. 방 이름 줄은 상대가 나간 방에서는 숨긴다.
- 2026-12-09 plan-cascade(in, M8-T13): 새 머지 PR #302(M9-T1 활동 소식 알림 끄기 DB)·#304(M8-T12 Step 1·2 문서)·#305(M8-T11 Step 1 문서). #302가 `messages_after_insert_push`·`push_allowed`·`set_notify_settings`(4인자)를 `20261123000901_activity_mute.sql`에서 다시 만들어 Task 12 Consumes의 최신 정의를 901로 고침. #304·#305는 수락 기준·ADR·이 계획만 바꿔 계획에 이미 반영돼 있고 코드 변경 없음. 세 PR 모두 Task 13 파일(`app/(modals)/challenge-edit/[id].tsx`, `src/features/challenge-alarms/AlarmEditor.tsx`)을 바꾸지 않음(`git show --stat 3b801b3 642c292 9e9ffc1`). 열린 `fix-in:M8` #252(Task 9 Step 6), #285(Task 11), #286(Task 12), #294(Task 13), #298(Task 9 Step 7), #299(Task 14)는 기존 처리 그대로. 게이트 #277·#278·#279·#306은 열려 있어 `남음` 유지.
- 2026-12-09 M8-T13 결정(조정자 답, 결정 M8-챌린지 고치기 알림 저장 A): [알림 저장]을 없애고 알림 절을 [저장] 위로 올린다. [저장]이 챌린지와 알림을 함께 저장하되 알림은 실제로 바뀐 경우에만 저장하고, 알림만 실패하면 화면을 닫지 않고 기존 알림 오류 문구를 알림 절에 보인다. 새 문구 없음, [닫기](X) 기존 동작 그대로. 알림만 실패해도 챌린지는 이미 저장돼 있고 다시 [저장]하면 같은 값으로 한 번 더 저장된다(`update_challenge`는 채팅 안내 등 부수효과 없음).
- 2026-12-09 M8-T13: 판단 로직을 `edit-save.ts`로 빼서 Jest로 시험한다(`app/`는 테스트 예외). Task 13 Files에 더함.
- 2026-12-09 plan-cascade(in, M8-T11 구현): 새 머지 PR #309(M9-T3 채팅 큰 글씨, 앱만)·#310(로고 이미지)·#311(M8-T12, `20261123000807_direct_room_names.sql`·`src/features/direct/`)·#312(M8-T13, `challenge-edit`·`edit-save.ts`). 넷 다 Task 11 Files와 `create_challenge`·`update_challenge`·`leave_group`·`kick_member`·`group_members` 트리거를 바꾸지 않음(`git diff --stat 27d9f77^1 27d9f77`, `a20ff1c`, `de8826d`, `4921cb9`). 마이그레이션은 801~805·807·901이 쓰여 `000806`은 비어 있어 Task 11 번호 그대로. Task 11 Step 4에 최신 정의 위치를 파일:줄로 적음(`20261123000004_challenges.sql:173`, `20261123000402_challenge_record_manage.sql:25`, `20261123000401_group_admin.sql:55,80-81,86,122,141`, `20261123000416_chat_images.sql:70`, `20261123000803_direct_rooms.sql:96`, `20261123000805_notes.sql:567,649`). 마지막 멤버 경로는 `left_at`을 채우지 않아 새 트리거와 충돌 없음. 열린 `fix-in:M8`(#252·#285·#298·#299)은 기존 처리 그대로, 새 이슈 없음. 게이트 #277·#278·#279·#306은 열려 있어 `남음` 유지.
- 2026-12-09 M8-T11: 보안 검토 ★로 세는 대상을 지금 멤버인 방으로 좁히고, 마이그레이션에서 이미 나간 멤버의 끝나지 않은 참여 행을 한 번 지움(2026-12-08 결정 "나가면 끝냄"을 이전에 나간 사람에게도 적용). 같은 챌린지 다시 참여는 셀 때 `NEW.challenge_id`를 빼서 거부하지 않음(계획 결함). 테스트 fixture 기본 종료일을 2027-12-31로 늘림(시한 문제는 #315).

## 막힌 것 / 물을 것
- 2026-12-03: Task 9는 M7(#223 셋로그식 기록)의 가로 3초 촬영 화면과 새김 모듈이 머지돼야 시작한다. #223 계획 번호가 M7이 아니면 Task 9의 `**Depends on:**`를 고친다.
- 2026-12-05: 남은 게이트 #277, #278, #279
- 2026-12-06: 수락 기준 변경 대기 #285, #286
- 2026-12-08: 후속 #295
- 2026-12-08: 수락 기준 변경 확인 #296(결정 M8-쪽지 차단 숨김 C, 이 PR에서 반영)
- 2026-12-06 M8-T4: 후속 #288
- 2026-12-08 M8-T8: 후속 #298
- 2026-12-08 M8-T12: 수락 기준 변경 확인 #286(Step 1 PR 머지 뒤 Step 3~5)
- 2026-12-09 M8-T11: 후속 #315
