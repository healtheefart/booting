# 07. 챙겨주기 알림 — 설계

> **없앰(2026-12-03, [ADR-0033](../../design-docs/decisions/ADR-0033-notes-challenge-alarms.md)).** 이 설계는 기록으로만 남긴다. 구현하지 않는다.
> 상태: 초안(일회성으로 바꿈 2026-11-25, [ADR-0022](../../design-docs/decisions/ADR-0022-care-one-time.md)) · 관련 문서: [요구사항](requirements.md)

## 화면
깊이는 탭 → 목록 → 상세 최대 3단계다(core-beliefs 16). 보내기·확인처럼 끝나면 돌아오는 흐름은 모달이라 세지 않는다. 그룹 홈([02-groups 설계](../02-groups/design.md))의 [채팅] [챌린지] 구분에 [챙겨주기]를 더한다. 화면에는 요일·시각·"매일" 같은 일정 말을 쓰지 않는다(ADR-0022).

| 화면 | 내용 | 깊이 | 수락 기준 |
|---|---|---|---|
| `app/group/[id]/index.tsx`의 [챙겨주기] 탭(`src/features/care/CareList.tsx`) | 이 그룹에서 내가 보냈거나 받은 챙겨주기 목록(최근 것부터). `care_list(group_id)`로 읽는다. 이모지·메시지, 상대 이름, 상태(다시 알리는 중 n/N, 확인, 미확인, 멈춤)를 보여 준다. 위에 [챙겨주기 보내기] 버튼 | 2 목록 | CARE-R7 |
| `app/group/[id]/care/[reminderId].tsx` | 챙겨주기 상세. 받은 것은 큰 "확인" 버튼(확인 전일 때)과 "이 사람의 챙겨주기 그만 받기"(누르면 확인 대화상자, `stop_care_from`), 그만 받는 중이면 대신 "다시 받기"(`resume_care_from`). 보낸 것은 상태와 보낸 시각, 다시 알리는 중이면 "취소"(누르면 확인 대화상자, `cancel_care`) | 3 상세 | CARE-R4, R9, R17, R18 |
| `app/(modals)/care-new/[groupId].tsx` | 보내기 모달. 받는 사람, 메시지(최대 50자, 글자 수 표시)와 예시 버튼, 이모지 1개(선택, 챌린지 아이콘과 같은 고르기), 다시 알리기 간격(1~60분), 총 횟수(1~10회), [보내기]. 받는 사람을 고르면 `care_receiver_reachable`로 받을 수 있는지 보고 안내를 띄운다. 보낸 뒤 `may_not_receive`가 true면 같은 안내를 다시 보여 준다 | 모달 | CARE-R1, R11~R13, R15 |
| `app/(modals)/care-ack/[reminderId].tsx` | 확인 모달. 전 연령이 쓰므로 "확인" 버튼을 크게 만든다 | 모달 | CARE-R4 |

- 확인 경로: 푸시의 "확인" 액션 버튼 한 번(앱이 열리며 `acknowledge_reminder`를 부르고 완료를 표시한다. `push_outbox.category_id`로 버튼을 붙인다), 또는 푸시를 눌러 연 확인 모달에서 한 번. 어느 쪽이든 앱을 연 뒤 2번 이내다.

## 데이터
- `care_reminders`(챙겨주기 한 건 = 보내기 한 번)
  - id, group_id, sender_id, receiver_id, message text check (char_length between 1 and 50, 공백만 금지), emoji text null(1~16자, 앱은 챌린지 아이콘 허용 목록으로 고른다), repeat_interval_min int check (between 1 and 60), max_repeats int check (between 1 and 10), sent_count int (0~max_repeats), last_sent_at timestamptz, acknowledged_at timestamptz, status: `sending | acknowledged | missed | canceled`, created_at
  - check: `sender_id <> receiver_id`
  - FK: `group_id` → `groups` on delete cascade, `sender_id`·`receiver_id` → `profiles` on delete cascade
- `care_stops`(group_id, receiver_id, sender_id, created_at, primary key (group_id, receiver_id, sender_id)): 받는 사람이 그 그룹에서 그 보호자의 챙겨주기를 그만 받기로 한 기록(CARE-R9).
- 푸시 대상은 `push_tokens`(user_id, token, platform, updated_at) 테이블에서 받는 사람의 모든 기기 토큰이다([01-auth](../01-auth/design.md)). 앱에서는 토큰을 읽을 수 없고 `send-push`가 service_role로 조회한다.
- 마지막 접속 시각은 `profiles.last_seen_at`을 쓴다(01-auth에서 앱을 열 때 갱신).
- RLS
  - `care_reminders`: select는 sender나 receiver만 할 수 있다. 앱은 insert·update·delete를 직접 하지 않는다(테이블 권한 회수, RPC로만).
  - `care_stops`: select는 그 receiver만 할 수 있다. 쓰기는 RPC로만 한다.
- 앱이 부르는 RPC는 `security definer`이고 `search_path`를 고정하며 `auth.uid()`를 검사한다. 내부 함수(`care_notify`, `care_dispatch_due`, `care_mark_missed`, `care_tick`, `end_care_for_member` 등)는 `auth.uid()`를 보지 않고, `public`·`anon`·`authenticated`의 실행 권한을 회수(revoke execute)해서 막는다. `care_blocked`는 `security definer`가 아니다(`search_path`만 고정).
  - `send_care(p_group_id, p_receiver_id, p_message, p_emoji, p_repeat_interval_min, p_max_repeats)` → `(reminder_id, may_not_receive)`: 호출자와 받는 사람이 모두 그 그룹 현재 멤버가 아니면 `care_not_member`, 같은 사람이면 `care_self_receiver`, 받는 사람이 이 보호자를 그만 받기로 했으면 `care_stopped`, 이 보호자가 이 받는 사람에게 보낸 것 가운데 `sending`이 있으면(그룹과 상관없이) `care_already_sending`(CARE-R16, 부분 유일 인덱스 `(sender_id, receiver_id) where status = 'sending'`가 최종 판정), 이 보호자가 이 받는 사람에게 마지막으로 보낸 지 10분이 안 됐으면(상태·그룹과 상관없이) `care_too_soon`(CARE-R19, 마이그레이션 `20261123000206`), 오늘(KST 새벽 4시 기준) 이 받는 사람에게 이미 10번 보냈으면(상태·그룹과 상관없이) `care_daily_limit`(CARE-R20, 마이그레이션 `20261123000207`). 같은 (보호자, 받는 사람) 쌍 키의 트랜잭션 잠금, 동시에 일어나는 그만 받기·그룹 나가기와 줄 세우려고 (그룹, 받는 사람, 보호자) 키의 트랜잭션 잠금과 두 멤버 행의 `for share` 잠금을 이 순서로 먼저 잡는다. 값 검사는 테이블 제약이 한다. 행을 `sent_count = 1`, `last_sent_at = now`, `status = sending`으로 넣고 첫 회차 푸시를 `push_outbox`에 넣는다(CARE-R1, R2). `may_not_receive`는 CARE-R13 판정이다.
  - `acknowledge_reminder(p_reminder_id)`: receiver만(보호자는 `care_not_receiver`, 제3자는 `care_not_found`). 이미 확인했으면 아무것도 하지 않고 성공한다. `canceled`이거나 보호자·받는 사람 중 한쪽이라도 그 그룹 현재 멤버가 아니면 `care_closed`(나간 뒤 늦은 확인이 그룹 밖으로 통보되지 않게). `acknowledged_at is null`일 때만 갱신하고, 처음 확인할 때만 보호자 푸시를 요청한다. `missed`의 늦은 확인도 받는다(#8, 2026-11-26 사용자 결정).
  - `stop_care_from(p_group_id, p_sender_id)`: 호출자나 보호자가 그 그룹 현재 멤버가 아니면 `care_not_member`(행·통보 없음), 자기 자신이면 `care_self_receiver`. `care_stops`에 넣고, 그 보호자에게서 받아 `sending`인 챙겨주기를 `canceled`로 바꾸며, 처음 그만 받을 때만 보호자에게 알린다(CARE-R9).
  - `resume_care_from(p_group_id, p_sender_id)`: 호출자가 그 그룹 현재 멤버가 아니면 `care_not_member`. 호출자의 `care_stops` 행(그 그룹, 그 보호자)을 지운다. 보호자에게 알리지 않고, 멈춘 챙겨주기는 되살리지 않는다. 그만 받지 않았어도 성공한다(CARE-R17).
  - `cancel_care(p_reminder_id)`: 보호자만(받는 사람은 `care_not_sender`, 제3자는 `care_not_found`). `sending`이면 `canceled`로 바꾸고 아무에게도 알리지 않는다. 이미 `canceled`면 성공, `acknowledged`·`missed`면 `care_closed`(CARE-R18).
  - `care_list(p_group_id, p_limit default 50)`: 그 그룹에서 내가 보냈거나 받은 챙겨주기를 최근 것부터 돌려준다.
  - `care_receiver_reachable(p_group_id, p_receiver_id)`: 보내기 화면 안내용. 받는 사람이 알림을 받을 수 있어 보이는지 돌려준다(CARE-R13).
- 그룹 이탈 처리: `group_members` 트리거가 `left_at`이 null에서 값으로 바뀔 때(그룹 나가기, 내보내기)와 행이 delete될 때(탈퇴 등) 모두 그 사람이 sender나 receiver인 그 그룹의 `sending` 챙겨주기를 `canceled`로 바꾼다(CARE-R14). 통보는 없다.
- 스케줄
  - 첫 알림은 `send_care`가 바로 `push_outbox`에 넣고, M2의 문 트리거(`push_outbox_after_insert_kick`)가 `send-push`를 깨운다.
  - `pg_cron`이 1분마다 SQL 함수 `care_tick()`을 부른다. `care_tick()`은 `care_dispatch_due`(다시 알리기)와 `care_mark_missed`(미확인 처리)를 차례로 부른다(챙겨주기 전용 Edge Function은 없다, ADR-0017).
  - 이때 `push_outbox`에 행마다 INSERT하므로 문 트리거가 그때마다 `send-push`를 깨우지 않게 `care_tick()`이 `app.push_kick_defer`를 켜 둔다(트랜잭션 안에서만, 끝나면 들어올 때의 값으로 되돌림). 넣은 행이 있으면 마지막에 `kick_send_push()`를 한 번만 부른다. 트리거 재정의는 M2 마이그레이션을 고치지 않고 `20261123000203_care_dispatch.sql`에 둔다.
  - `care_dispatch_due`는 `status = sending`, `sent_count < max_repeats`, `last_sent_at + interval <= now()`인 챙겨주기를 `for update skip locked`로 잡고, 보내기 전에 `sent_count`와 `last_sent_at`을 갱신한 뒤 회차 푸시를 넣는다.
  - `max_repeats`에 도달한 뒤 간격이 지나면 `missed`로 바꾸고 보호자에게 미확인 푸시를 보낸다.
- 받지 못할 수 있음 판정(CARE-R13): 유효한 토큰이 0개이거나(`send-push`가 `DeviceNotRegistered` 토큰을 지우므로 모든 토큰이 무효였던 경우도 여기에 걸린다), `last_seen_at`이 없거나 14일을 넘었다. 알림 권한 꺼짐은 서버가 알 수 없어 보지 않는다(#7 결정). 보내기 화면에서만 안내하고, 다시 알리기 때 따로 푸시하지 않는다(보호자는 보낼 때 이미 안내를 봤다).
- 푸시는 모두 `push_outbox` 행으로 넣고 공통 Edge Function `send-push`가 보낸다.
  - 회차: `kind 'care_reminder'`, 제목 `'{보호자 닉네임}님의 챙겨주기'`, 본문 `'{이모지 }{메시지} ({n}/{max_repeats})'`, data `{kind:'care_reminder', reminderId}`, `category_id 'care_reminder'`("확인" 버튼).
  - 보호자 통보: `kind 'care_status'`, 제목 `'챙겨주기'`, data `{kind:'care_status', groupId, reminderId?}`. 본문: 확인 `'{받는 사람}님이 '{메시지}'를 확인했어요'`, 미확인 `'{받는 사람}님이 '{메시지}'를 확인하지 않았어요'`, 그만 받기 `'{받는 사람}님이 챙겨주기를 그만 받기로 했어요'`.

## 흐름
1. 보호자가 보낸다 → `send_care` → `care_reminders`를 `sending`으로 insert하고 첫 회차 푸시를 `push_outbox`에 넣는다 → `send-push`가 받는 사람의 모든 기기로 보낸다. 받지 못할 수 있으면 보호자 화면에 안내를 띄운다.
2. 1분마다 cron → `care_tick()` → 간격이 지난 챙겨주기의 다음 회차를 `push_outbox`에 넣는다.
3. 받는 사람이 확인한다 → `acknowledge_reminder` → `acknowledged`로 바뀌고 보호자에게 "확인했어요" 푸시를 보낸다.
4. 확인하지 않은 채 횟수를 다 쓰면 → `missed`로 바뀌고 보호자에게 "확인하지 않았어요" 푸시를 보낸다.
5. 받는 사람이 "그만 받기"를 누르면 → `care_stops`에 남고, 다시 알리는 중인 것은 `canceled`, 보호자에게 알린다. 이후 그 보호자의 `send_care`는 `care_stopped`.
6. 받는 사람이 상세에서 "다시 받기"를 누르면 → `care_stops` 행이 지워지고 그 보호자가 다시 보낼 수 있다. 보호자에게 알리지 않는다.
7. 보호자가 다시 알리는 중인 것을 "취소"하면 → `canceled`로 바뀌고 다시 알리기가 멈춘다. 받는 사람에게 알리지 않는다. 그 뒤 같은 받는 사람에게 새로 보낼 수 있다.
8. 둘 중 한 사람이 그룹을 나가면 → 트리거가 다시 알리는 중인 것을 `canceled`로 바꾼다.

## 엣지 케이스
- cron이 겹쳐 실행되거나 함수를 다시 시도할 때 같은 푸시를 두 번 보내는 문제. 행 잠금과 `sent_count` 조건부 갱신으로 막는다.
- 마지막 회차를 보낸 직후 확인과 미확인 판정이 동시에 일어나는 경쟁 상태.
- 차단: 받는 사람이 보호자를 차단했으면 보내지 않는다([08-social](../08-social/requirements.md)). M3는 `care_blocked()` 자리 함수(항상 false)로 첫 알림과 다시 알리기 두 경로를 막아 두고 M5가 바꾼다.
- Expo Push가 `DeviceNotRegistered`를 돌려주면 그 토큰을 `push_tokens`에서 지운다.
- 남발: 수락이 없으므로 같은 받는 사람에게 다시 알리는 중인 챙겨주기는 보호자마다 1건으로 제한한다(CARE-R16). 여러 그룹을 함께 쓰는 두 사람도 같은 제한을 받는다. 취소하고 바로 다시 보내기를 되풀이하지 못하게 같은 사람에게는 10분에 1번, 하루 10번까지만 새로 보낸다(CARE-R19, R20). 그래도 원하지 않으면 그만 받기로 끊는다.

## 테스트
| 수락 기준 | 방법 |
|---|---|
| CARE-R1, R7 | test:db: 다른 그룹 멤버나 자기 자신을 받는 사람으로 지정하면 거부, 그만 받기 뒤 `care_stopped`, 제3자 select 0행, 앱의 직접 insert·update 거부 |
| CARE-R2, R3, R5 | test:db: 보내면 바로 1회차 outbox, 시각을 주입해 다시 알리기 간격, 중복 없음, 미확인 전이 |
| CARE-R4 | test:db: receiver가 아니면 거부, 두 번 확인해도 보호자 푸시 요청 1회 |
| CARE-R9 | test:db: 그만 받기 뒤 다시 알리는 중인 것 `canceled`, 이후 보내기 거부, 보호자 통보 1회, 다른 그룹·다른 보호자는 영향 없음 |
| CARE-R11, R12, R15 | test:db: check 제약(메시지 51자·공백만, 간격 0·61, 횟수 0·11 거부, 이모지 길이). Jest: 보내기 폼 zod 스키마, 이모지 허용 목록 |
| CARE-R16 | test:db: 다시 알리는 중이면 `care_already_sending`(다른 그룹 포함), 끝나면 다시 보낼 수 있음, 부분 유일 인덱스가 직접 insert도 막음 |
| CARE-R17 | test:db: 다시 받기 뒤 `care_stops` 0행·다시 보내기 가능·통보 없음, 다른 그룹 그만 받기는 그대로, 그룹 밖은 `care_not_member` |
| CARE-R18 | test:db: 보호자 취소 시 `canceled`·통보 없음·이후 `care_tick` 0행, 받는 사람 `care_not_sender`, 끝난 것은 `care_closed` |
| CARE-R19 | test:db: 10분 안에 다시 보내면 `care_too_soon`(끝난 것·취소한 것·다른 그룹 포함), 10분이 지나면 허용, 다른 받는 사람·보호자는 영향 없음, 다시 알리는 중이면 `care_already_sending`이 먼저 |
| CARE-R20 | test:db: 하루 10번 뒤 `care_daily_limit`(끝난 것·취소한 것·다른 그룹 포함), KST 새벽 4시가 지나면 허용, 다른 받는 사람·보호자는 따로 셈, `care_already_sending`·`care_too_soon`이 먼저 |
| CARE-R13 | test:db: 토큰 0개, 14일 미접속에서 `may_not_receive` true |
| CARE-R14 | test:db: 그룹 나가기·멤버 삭제 시 `canceled` |
| 전체 | 기기 E2E: 보내기 → 바로 1회차 → 간격 1분·3회 → 확인 시 보호자 푸시 → 미확인 시 보호자 미확인 푸시 → 그만 받기 → 다시 받기 → 보호자 취소 |
