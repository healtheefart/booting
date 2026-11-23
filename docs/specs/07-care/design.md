# 07. 챙겨주기 알림 — 설계
> 상태: 초안(미정 반영 2026-11-10) · 관련 문서: [요구사항](requirements.md)

## 화면
- `app/group/[id]/care/index.tsx`: 내가 보낸 알림과 받은 알림 목록. 오늘 인스턴스 상태(대기, 발송 n/N, 확인, 미확인)와 알림 상태(수락 대기, 진행 중, 거절됨, 그만 받음, 종료)를 보여 준다. 받지 못할 수 있으면 경고 배지를 단다(CARE-R13).
- `app/group/[id]/care/new.tsx`, `app/group/[id]/care/[reminderId].tsx`: 만들기와 수정 화면
  - 받는 사람, 요일(매일 / 월~일 칩), 시각 여러 개, 간격(1~60분), 횟수(1~10회)
  - 문구 입력(최대 50자, 글자 수 표시)과 예시 버튼
  - 켜기/끄기
- `app/care/request/[reminderId].tsx`: 받는 사람의 수락·거절 화면. 수락 요청 푸시를 누르면 열린다(CARE-R8).
- 받은 알림 상세에 "그만 받기" 버튼을 두고, 누르면 확인 대화상자를 띄운다(CARE-R9).
- 발송 푸시를 누르면 딥링크로 해당 인스턴스의 확인 화면이 열린다. 전 연령이 쓰므로 "확인" 버튼을 크게 만든다.

## 데이터
- `care_reminders`(id, group_id, sender_id, receiver_id, days smallint[] (1=월 … 7=일, 매일이면 1~7 전부), times time[], repeat_interval_min int check (between 1 and 60), max_repeats int check (between 1 and 10), message text check (char_length between 1 and 50), status: pending | active | declined | stopped_by_receiver | ended, enabled bool, created_at, responded_at)
  - check: `sender_id <> receiver_id`, `cardinality(times) >= 1`, `cardinality(days) >= 1`
- `care_reminder_instances`(id, reminder_id, scheduled_at timestamptz, sent_count int default 0, last_sent_at timestamptz, acknowledged_at timestamptz, status: pending | sending | acknowledged | missed | canceled)
- 푸시 대상은 `push_tokens`(user_id, token, platform, updated_at) 테이블에서 받는 사람의 모든 기기 토큰이다([01-auth](../01-auth/design.md)). 앱에서는 토큰을 읽을 수 없고 Edge Function이 service_role로 조회한다.
- 마지막 접속 시각은 `profiles.last_seen_at`을 쓴다(01-auth에서 앱을 열 때 갱신. 컬럼이 없으면 01-auth에 추가 요청).
- RLS
  - `care_reminders`: select는 sender나 receiver만 할 수 있다. insert와 일반 update(시각, 간격, 문구, enabled)는 sender만 할 수 있다. 상태 변경(수락, 거절, 그만 받기)은 RPC로만 한다. 저장할 때 sender와 receiver가 모두 `group_id`의 멤버인지 검사한다.
  - `care_reminder_instances`: select는 sender나 receiver만 할 수 있다. 앱에서 직접 update하지 않고 RPC로만 바꾼다.
- RPC는 모두 `security definer`이고 `search_path`를 고정하며 `auth.uid()`를 검사한다.
  - `respond_care_request(p_reminder_id, p_accept bool)`: receiver만 부를 수 있고 `pending`일 때만 동작한다. 수락하면 `active`로 바꾸고 인스턴스를 만든다. 거절하면 `declined`로 바꾼다. 어느 쪽이든 보호자 푸시를 요청한다(CARE-R8).
  - `stop_care_reminder(p_reminder_id)`: receiver만 부를 수 있고 `active`일 때만 동작한다. `stopped_by_receiver`로 바꾸고, 남은 인스턴스를 `canceled`로 바꾸고, 보호자 푸시를 요청한다(CARE-R9).
  - `acknowledge_reminder(p_instance_id)`: `auth.uid() = receiver_id`를 검사한다. `acknowledged_at is null`일 때만 갱신하고, 처음 확인할 때만 보호자 푸시를 요청한다(CARE-R4).
- 그룹 이탈 처리: `group_members` delete 트리거(그룹 나가기, 내보내기, 탈퇴 모두)가 그 사람이 sender나 receiver인 그 그룹의 알림을 `ended`로 바꾸고 남은 인스턴스를 `canceled`로 바꾼다(CARE-R14).
- 스케줄
  - `pg_cron`이 1분마다 SQL 함수 `care_tick()`을 부른다(챙겨주기 전용 Edge Function은 없다, ADR-0017).
  - 이 함수는 `status = active and enabled` 알림의 인스턴스 가운데 보낼 차례인 것(`status in (pending, sending)` and (`sent_count = 0` and `scheduled_at <= now()` or `last_sent_at + interval <= now()`))을 `for update skip locked`로 잡는다. 그리고 `sent_count`와 `last_sent_at`을 갱신하고, 회차 푸시를 `push_outbox`에 넣는다. 실제 발송은 M2 `send-push`가 한다.
  - `max_repeats`에 도달한 뒤 간격이 지나면 `missed`로 바꾸고 보호자에게 미확인 푸시를 보낸다.
  - 받지 못할 수 있음 판정(CARE-R13): 유효한 토큰이 0개이거나(`send-push`가 `DeviceNotRegistered` 토큰을 지우므로 모든 토큰이 무효였던 경우도 여기에 걸린다), `last_seen_at`이 14일을 넘었으면 보호자에게 안내 푸시를 보낸다. 알림마다 하루 한 번만 보내도록 `care_reminders.last_warned_on date`로 막는다.
- 인스턴스 생성: 일일 cron이 다음 날의 인스턴스를 미리 만든다. 수락하는 순간에는 오늘 남은 시각과 내일의 인스턴스를 만든다. `days`에 포함된 요일의 `times`마다 하나씩 만들고, 요일은 KST로 계산한다.
- 푸시는 모두 `push_outbox` 행으로 넣고 공통 Edge Function `send-push`가 보낸다(수락 요청·보호자 통보 포함). 본문은 `message`, 제목은 "<보호자 이름>님의 챙겨주기"이고, 회차를 "(1/3)"처럼 덧붙인다.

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
| CARE-R2, R3, R5 | pgTAP 또는 Edge Function 단위 테스트: 시각을 주입해 발송 대상 선정, 중복 없음, 미확인 전이, 모든 기기 토큰 대상 |
| CARE-R4 | pgTAP(test:db): receiver가 아니면 거부, 두 번 확인해도 보호자 푸시 요청 1회 |
| CARE-R6 | pgTAP(test:db): enabled=false이면 발송 대상에서 빠짐 |
| CARE-R8, R9 | pgTAP(test:db): sender는 수락·그만 받기 불가, 상태 전이, `declined`·`stopped_by_receiver`이면 발송 대상에서 빠짐 |
| CARE-R10 | pgTAP: 요일·여러 시각에서 인스턴스 생성 개수(KST 요일 경계) |
| CARE-R11, R12 | pgTAP: check 제약(문구 51자, 간격 0·61, 횟수 0·11 거부). Jest: 폼 zod 스키마 |
| CARE-R13 | Edge Function 단위 테스트: 토큰 0개, 14일 미접속에서 보호자 안내 1회/일 |
| CARE-R14 | pgTAP(test:db): 그룹 멤버 삭제 시 `ended`, 인스턴스 `canceled` |
| 전체 | 기기 E2E: 수락 → 간격 1분·3회 → 반복 푸시 수신 → 확인 시 보호자 푸시 → 미확인 시 보호자 미확인 푸시 |
