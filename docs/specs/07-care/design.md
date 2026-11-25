# 07. 챙겨주기 알림 — 설계
> 상태: 초안(미정 반영 2026-11-10) · 관련 문서: [요구사항](requirements.md)

## 화면
깊이는 탭 → 목록 → 상세 최대 3단계다(core-beliefs 16). 만들기·수정·수락·확인처럼 끝나면 돌아오는 흐름은 모달이라 세지 않는다. 그룹 홈([02-groups 설계](../02-groups/design.md))의 [채팅] [챌린지] 구분에 [챙겨주기]를 더한다.

| 화면 | 내용 | 깊이 | 수락 기준 |
|---|---|---|---|
| `app/group/[id]/index.tsx`의 [챙겨주기] 탭(`src/features/care/CareList.tsx`) | 내가 보낸 알림과 받은 알림 목록. `care_list(group_id)`로 읽는다. 오늘 인스턴스 상태(대기, 발송 n/N, 확인, 미확인)와 알림 상태(수락 대기, 진행 중, 거절됨, 그만 받음, 종료)를 보여 준다. 받지 못할 수 있으면(`may_not_receive`) 경고 배지를 단다 | 2 목록 | CARE-R13 |
| `app/group/[id]/care/[reminderId].tsx` | 알림 상세. 보낸 알림은 오늘 인스턴스와 수정 버튼, 받은 알림은 "그만 받기" 버튼(누르면 확인 대화상자, `stop_care_reminder`) | 3 상세 | CARE-R9 |
| `app/(modals)/care-new/[groupId].tsx` | 만들기 모달. 받는 사람, 요일(매일 / 월~일 칩), 시각 여러 개, 간격(1~60분), 횟수(1~10회), 문구(최대 50자, 글자 수 표시)와 예시 버튼, 켜기/끄기. 받는 사람을 고르면 `care_receiver_reachable`로 받을 수 있는지 보고 안내를 띄운다 | 모달 | CARE-R11, R12, R13 |
| `app/(modals)/care-edit/[reminderId].tsx` | 수정 모달. 받는 사람을 바꾸면 `change_care_receiver`를 부른다(다시 수락 대기가 된다) | 모달 | CARE-R6 |
| `app/(modals)/care-request/[reminderId].tsx` | 받는 사람의 수락·거절 모달(`respond_care_request`). 수락 요청 푸시를 누르면 열린다 | 모달 | CARE-R8 |
| `app/(modals)/care-ack/[instanceId].tsx` | 확인 모달. 전 연령이 쓰므로 "확인" 버튼을 크게 만든다 | 모달 | CARE-R4 |

- 확인 경로: 푸시의 "확인" 액션 버튼 한 번(앱이 열리며 `acknowledge_reminder`를 부르고 완료를 표시한다. `push_outbox.category_id`로 버튼을 붙인다), 또는 푸시를 눌러 연 확인 모달에서 한 번. 어느 쪽이든 앱을 연 뒤 2번 이내다.

## 데이터
- `care_reminders`(id, group_id, sender_id, receiver_id, days smallint[] (1=월 … 7=일, 매일이면 1~7 전부), times time[], repeat_interval_min int check (between 1 and 60), max_repeats int check (between 1 and 10), message text check (char_length between 1 and 50), status: pending | active | declined | stopped_by_receiver | ended, enabled bool, created_at, responded_at, last_warned_on date (받지 못할 수 있음 안내를 마지막으로 보낸 KST 날짜))
  - check: `sender_id <> receiver_id`, `cardinality(times) >= 1`, `cardinality(days) >= 1`
- `care_reminder_instances`(id, reminder_id, scheduled_at timestamptz (unique (reminder_id, scheduled_at)), sent_count int default 0, last_sent_at timestamptz, acknowledged_at timestamptz, status: pending | sending | acknowledged | missed | canceled)
- 푸시 대상은 `push_tokens`(user_id, token, platform, updated_at) 테이블에서 받는 사람의 모든 기기 토큰이다([01-auth](../01-auth/design.md)). 앱에서는 토큰을 읽을 수 없고 `send-push`가 service_role로 조회한다.
- 마지막 접속 시각은 `profiles.last_seen_at`을 쓴다(01-auth에서 앱을 열 때 갱신. 컬럼이 없으면 01-auth에 추가 요청).
- RLS
  - `care_reminders`: select는 sender나 receiver만 할 수 있다. insert와 일반 update(시각, 간격, 문구, enabled)는 sender만 할 수 있다. 상태 변경(수락, 거절, 그만 받기)은 RPC로만 한다. 보호 컬럼(id, group_id, sender_id, receiver_id, status, created_at, responded_at, last_warned_on)은 일반 update로 바꾸면 `care_protected_column`, 끝난 알림(declined, stopped_by_receiver, ended)을 일반 update로 고치면 `care_not_active`로 거부한다(`care_reminders_before_update` 트리거. RPC는 `app.care_rpc` 플래그를 잠깐 켰다가 들어올 때의 값으로 되돌린다). 보호자의 일반 수정은 컬럼 권한(`grant update (days, times, repeat_interval_min, max_repeats, message, enabled)`)으로 이 6개 컬럼만 된다. `app.care_rpc`는 누구나 켤 수 있으므로 트리거는 두 번째 방어다. 저장할 때 sender와 receiver가 모두 `group_id`의 멤버인지 검사한다.
  - `care_reminder_instances`: select는 sender나 receiver만 할 수 있다. 앱에서 직접 update하지 않고 RPC로만 바꾼다.
- 앱이 부르는 RPC는 `security definer`이고 `search_path`를 고정하며 `auth.uid()`를 검사한다. 내부 함수(`care_notify`, `care_dispatch_due`, `care_mark_missed`, `care_tick`, `end_care_for_member` 등)는 `auth.uid()`를 보지 않고, `anon`·`authenticated`의 실행 권한을 회수(revoke execute)해서 막는다. `care_blocked`와 `care_reminders_before_update`는 `security definer`가 아니다(`search_path`만 고정).
  - `respond_care_request(p_reminder_id, p_accept bool)`: receiver만 부를 수 있고 `pending`일 때만 동작한다. 수락하면 `active`로 바꾸고 인스턴스를 만든다. 거절하면 `declined`로 바꾼다. 어느 쪽이든 보호자 푸시를 요청한다(`care_notify`, CARE-R8).
  - `stop_care_reminder(p_reminder_id)`: receiver만 부를 수 있고 `active`일 때만 동작한다. `stopped_by_receiver`로 바꾸고, 남은 인스턴스를 `canceled`로 바꾸고, 보호자 푸시를 요청한다(CARE-R9).
  - `change_care_receiver(p_reminder_id, p_receiver_id)`: sender만 부를 수 있다. 받는 사람을 바꾸고 다시 수락을 받는다.
  - `acknowledge_reminder(p_instance_id)`: `auth.uid() = receiver_id`를 검사한다. `acknowledged_at is null`일 때만 갱신하고, 처음 확인할 때만 보호자 푸시를 요청한다. 알림이 `active`이면 `missed`인 인스턴스의 늦은 확인도 받는다. 인스턴스가 `canceled`이거나 알림이 `active`가 아니면(그만 받기, 그룹 이탈로 `ended` 등) `care_instance_closed`로 거부하고 보호자 푸시도 없다(CARE-R4).
  - `care_list(p_group_id)`: 그 그룹에서 내가 보냈거나 받은 알림과 KST 오늘 인스턴스, `may_not_receive`를 돌려준다. `may_not_receive`는 내가 보낸 `pending`·`active` 알림에만 값이 있고 나머지는 null이다.
  - `care_receiver_reachable(p_group_id, p_receiver_id)`: 만들기 화면 안내용. 받는 사람이 알림을 받을 수 있어 보이는지 돌려준다(CARE-R13).
- 그룹 이탈 처리: `group_members` 트리거가 `left_at`이 null에서 값으로 바뀔 때(그룹 나가기, 내보내기)와 행이 delete될 때(탈퇴 등) 모두 그 사람이 sender나 receiver인 그 그룹의 알림을 `ended`로 바꾸고 남은 인스턴스를 `canceled`로 바꾼다(CARE-R14).
- 스케줄
  - `pg_cron`이 1분마다 SQL 함수 `care_tick()`을 부른다. `care_tick()`은 `care_dispatch_due`(발송)와 `care_mark_missed`(미확인 처리)를 차례로 부른다(챙겨주기 전용 Edge Function과 이벤트 테이블은 없다, ADR-0017).
  - 발송·미확인 처리는 `push_outbox`에 행마다 INSERT하므로, M2의 문 트리거(`push_outbox_after_insert_kick`)가 그때마다 `send-push`를 깨우지 않게 `care_tick()`이 `app.push_kick_defer`를 켜 둔다(트랜잭션 안에서만, 끝나면 들어올 때의 값으로 되돌림). 넣은 행이 있으면(sent + missed > 0) 마지막에 `kick_send_push()`를 한 번만 부른다. 트리거 재정의는 M2 마이그레이션을 고치지 않고 `20261123000203_care_dispatch.sql`에 둔다.
  - 이 함수는 `status = active and enabled` 알림의 인스턴스 가운데 보낼 차례인 것(`status in (pending, sending)` and (`sent_count = 0` and `scheduled_at <= now()` or `last_sent_at + interval <= now()`))을 `for update skip locked`로 잡는다. 그리고 `sent_count`와 `last_sent_at`을 갱신하고, 회차 푸시를 `push_outbox`에 넣는다. 실제 발송은 M2 `send-push`가 한다.
  - `max_repeats`에 도달한 뒤 간격이 지나면 `missed`로 바꾸고 보호자에게 미확인 푸시를 보낸다.
  - 받지 못할 수 있음 판정(CARE-R13): 유효한 토큰이 0개이거나(`send-push`가 `DeviceNotRegistered` 토큰을 지우므로 모든 토큰이 무효였던 경우도 여기에 걸린다), `last_seen_at`이 14일을 넘었으면 보호자에게 안내 푸시를 보낸다. 알림마다 하루 한 번만 보내도록 `care_reminders.last_warned_on date`로 막는다.
- 인스턴스 생성: 일일 cron이 `care_generate_tomorrow()`로 다음 날의 인스턴스를 미리 만든다. 수락하는 순간에는 오늘 남은 시각과 내일의 인스턴스를 만든다. `days`에 포함된 요일의 `times`마다 하나씩 만들고, 요일은 KST로 계산한다.
- 푸시는 모두 `push_outbox` 행으로 넣고 공통 Edge Function `send-push`가 보낸다(수락 요청·보호자 통보 포함). 내부 함수 `care_notify`가 이 행을 넣는다. 본문은 `message`, 제목은 "<보호자 이름>님의 챙겨주기"이고, 회차를 "(1/3)"처럼 덧붙인다. 회차 푸시에는 `category_id`를 넣어 "확인" 버튼을 붙인다.

## 흐름
1. 보호자가 저장한다 → `care_reminders`를 `pending`으로 insert → 받는 사람에게 수락 요청 푸시를 보낸다. 받는 사람이 받지 못할 수 있으면 이 시점에 보호자 화면에 안내를 띄운다.
2. 받는 사람이 수락한다 → `respond_care_request(true)` → `active`로 바뀌고 인스턴스가 생기며, 보호자에게 "수락했어요" 푸시를 보낸다. 거절하면 `declined`가 되고 보호자에게 "거절했어요" 푸시를 보낸다.
3. 1분마다 cron → `care_tick()` → `push_outbox` → `send-push`가 받는 사람의 모든 기기로 푸시를 보낸다.
4. 받는 사람이 확인한다 → `acknowledge_reminder` → `acknowledged`로 바뀌고 보호자에게 "확인했어요" 푸시를 보낸다.
5. 확인하지 않은 채 횟수를 다 쓰면 → `missed`로 바뀌고 보호자에게 "확인하지 않았어요" 푸시를 보낸다.
6. 받는 사람이 "그만 받기"를 누르면 → `stopped_by_receiver`로 바뀌고 보호자에게 알린다.
7. 둘 중 한 사람이 그룹을 나가면 → 트리거가 `ended`로 바꾼다.

## 엣지 케이스
- cron이 겹쳐 실행되거나 함수를 다시 시도할 때 같은 푸시를 두 번 보내는 문제. 행 잠금과 `sent_count` 조건부 갱신으로 막는다.
- 마지막 회차를 보낸 직후 확인과 미확인 판정이 동시에 일어나는 경쟁 상태.
- 보호자가 알림을 끄거나 고쳤을 때 이미 만든 오늘 인스턴스 처리.
- 수락 대기 중에 보호자가 알림을 지우거나, 받는 사람이 그룹을 나가는 경우.
- 차단: 받는 사람이 보호자를 차단했으면 발송하지 않는다([08-social](../08-social/requirements.md)). 수락 요청도 보내지 않는다.
- Expo Push가 `DeviceNotRegistered`를 돌려주면 그 토큰을 `push_tokens`에서 지운다.
- 새벽 시간대 알림. KST는 서머타임이 없다.

## 테스트
| 수락 기준 | 방법 |
|---|---|
| CARE-R1, R7 | pgTAP(test:db): 다른 그룹 멤버나 자기 자신을 받는 사람으로 지정하면 거부, `pending`일 때 인스턴스 0개, 제3자 select 0행 |
| CARE-R2, R3, R5 | pgTAP(test:db): 시각을 주입해 발송 대상 선정, 중복 없음, 미확인 전이, 모든 기기 토큰 대상 |
| CARE-R4 | pgTAP(test:db): receiver가 아니면 거부, 두 번 확인해도 보호자 푸시 요청 1회 |
| CARE-R6 | pgTAP(test:db): enabled=false이면 발송 대상에서 빠짐 |
| CARE-R8, R9 | pgTAP(test:db): sender는 수락·그만 받기 불가, 상태 전이, `declined`·`stopped_by_receiver`이면 발송 대상에서 빠짐 |
| CARE-R10 | pgTAP: 요일·여러 시각에서 인스턴스 생성 개수(KST 요일 경계) |
| CARE-R11, R12 | pgTAP: check 제약(문구 51자, 간격 0·61, 횟수 0·11 거부). Jest: 폼 zod 스키마 |
| CARE-R13 | pgTAP(test:db): 토큰 0개, 14일 미접속에서 보호자 안내 1회/일 |
| CARE-R14 | pgTAP(test:db): 그룹 멤버 삭제 시 `ended`, 인스턴스 `canceled` |
| 전체 | 기기 E2E: 수락 → 간격 1분·3회 → 반복 푸시 수신 → 확인 시 보호자 푸시 → 미확인 시 보호자 미확인 푸시 |
