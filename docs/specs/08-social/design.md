# 08. 상호작용·안전 — 설계
> 상태: 초안(미정 반영 2026-11-10) · 관련 문서: [요구사항](requirements.md)

## 화면
- 기록 카드, 하루 영상 화면(`app/challenge/[id]/reel/[userId]/[day].tsx`), 채팅 메시지에 리액션 바(6종)를 붙인다. 댓글(SOC-R2)은 [ADR-0035](../../design-docs/decisions/ADR-0035-reply-instead-of-comments.md)로 없앴고, 채팅 답장이 대신한다.
- 찌르기 버튼(SOC-R3, R10, R11)은 없앴다([ADR-0033](../../design-docs/decisions/ADR-0033-notes-challenge-alarms.md)).
- 길게 누르기 메뉴: 신고(사유 5종 시트, 기타는 입력란), 차단
- 채팅에서 차단한 사람의 메시지는 접힌 행("차단한 사용자의 메시지")으로 그린다(SOC-R12).
- `app/settings/index.tsx`: 큰 글씨 모드, 차단 목록, 개인정보처리방침, 이용약관, 계정 삭제
- `app/settings/blocked.tsx`, `app/settings/delete-account.tsx`

## 데이터
- 대상 컬럼(`reactions`, M4 `20261123000302_reactions_comments.sql`에서 확정):
  - `target_type text check in ('record','day_reel','message')`
  - `record_id`(→ records, on delete cascade), `message_id`(→ messages, on delete cascade), `reel_user_id`(→ profiles, on delete cascade), `reel_challenge_id`(→ challenges, on delete cascade), `reel_day_key date`: 모두 null 허용이고, check 제약으로 `target_type`에 맞는 컬럼만 채운다(record → `record_id`, message → `message_id`, day_reel → `reel_user_id`·`reel_challenge_id`·`reel_day_key`).
  - `group_id not null`(→ groups, on delete cascade): RPC가 대상에서 계산해 넣는다(record → 기록의 챌린지 그룹, message → 메시지 그룹, day_reel → 챌린지 그룹). RLS가 이 값으로 그룹 범위를 판정한다.
  - 하루 영상 대상은 (user_id, challenge_id, day_key) 조합이고, 그 조합에 기록이 1건 이상 있어야 한다.
- `reactions`(id, 대상 컬럼, user_id, kind, created_at)
  - `kind` check: `in ('thumbs_up','heart','clap','fire','laugh','muscle')`(SOC-R1)
  - 유일 제약: `unique nulls not distinct (user_id, kind, target_type, record_id, message_id, reel_user_id, reel_challenge_id, reel_day_key)`
- `comments` 테이블과 `add_comment`·`delete_comment` RPC는 `20261123000703_drop_comments.sql`에서 지웠다(ADR-0035).
- `reactions`는 select 정책만 둔다(`is_group_member(group_id)`). 쓰기는 RPC(`security definer`, anon 실행 회수)로만 한다.
  - `toggle_reaction(p_target_type, p_target_id, p_reel_user_id, p_reel_challenge_id, p_reel_day_key, p_kind) returns boolean`(true = 켜짐)
  - 오류 코드: `invalid_target`, `not_member`, `invalid_reaction`
- `nudges` 테이블과 `send_nudge`·`nudge_targets` RPC는 `20261123000801_remove_care_nudge.sql`에서 지웠다(ADR-0033).
- `reports`(id, reporter_id, target_type: record | message | user, target_id, group_id, reason: spam | abuse | sexual | violence | other, detail text check (char_length <= 200), created_at)
  - insert는 본인만, select는 본인이 낸 신고만 할 수 있다. 운영자는 service_role로 본다.
  - 유일 제약 (reporter_id, target_type, target_id): 같은 사람이 두 번 신고해도 한 번으로 센다.
  - insert 트리거: 같은 대상의 서로 다른 신고자가 3명 이상이면 `hidden_contents`(target_type, target_id, hidden_at, reason='auto_report')에 넣는다(SOC-R14).
  - 운영자 알림: insert 트리거가 pg_net으로 Edge Function `notify-operator`를 깨우고, 시크릿 `OPERATOR_USER_ID`(운영자 앱 계정)에게 `push_outbox` 행을 넣어 푸시로 보낸다. 메일은 쓰지 않는다(결정 #21, ADR-0013 덧붙임).
  - 신고한 기록·메시지는 신고한 사람에게 바로, 계속 숨긴다(`is_hidden_for_me`). 사용자 신고는 숨기지 않는다(결정 #20).
- `hidden_contents`: 기록, 메시지 조회 정책이 숨김 대상을 뺀다. 운영자가 지우거나 이용을 제한하면 같은 테이블이나 `user_restrictions`에 남긴다.
- `blocks`(blocker_id, blocked_id, created_at): 한 방향이다.
  - 기록, 하루 영상(`day_reel`), 랭킹(`challenge_ranking`) 조회에서 `blocked_id`를 뺀다.
  - 채팅 `messages` 조회는 행을 빼지 않고 view `chat_messages`(security_invoker)가 `is_blocked_sender bool`(보낸 사람, 활동 소식은 기록 주인)을 계산해 돌려준다. 앱은 이 값으로 접힌 행을 그린다. 대화 순서를 지키기 위해서다.
  - 받는 사람이 보낸 사람을 차단했으면 채팅·활동 소식 푸시를 보내지 않는다. `push_outbox`에 보낸 사람 열이 없어 `send-push`가 아니라 받는 사람을 정하는 SQL(`messages_after_insert_push`)에서 거른다(ADR-0013). 찌르기·챙겨주기는 없앴다(ADR-0033).
  - 차단당한 사람에게는 어떤 표시도 하지 않는다(SOC-R12).
- RLS: 모든 테이블은 대상의 `group_id`를 따라가 그룹 멤버인지 검사한다(SOC-R4).
- 계정 삭제: Edge Function `delete-account`가 service_role로 아래 순서대로 처리한다. 앱에는 service_role 키를 넣지 않는다. 단계마다 멱등이다(SOC-R7, R13).
  1. owner였던 그룹: 다른 멤버가 있으면 `joined_at`이 가장 이른 멤버에게 owner를 넘기고, 없으면 그룹을 지운다(02-groups와 같은 함수를 쓴다).
  2. 기록: 본인 `records`와 Storage의 영상·썸네일을 지운다. 진행률은 다시 계산된다.
  3. 메시지: `user_id`를 null로 바꾸고 `author_deleted = true`로 표시한다. 앱은 이 값으로 "탈퇴한 사용자"를 보여 준다.
  4. 리액션, 차단, 신고(본인이 낸 것), `push_tokens`, `challenge_participants`, `group_members`를 지운다.
  5. `profiles`와 `auth.users`를 지운다.
  - 본인이 만든 `challenges`는 남긴다. `created_by`는 null로 바꾸고 "탈퇴한 사용자"로 표시한다.
- `profiles.large_text bool`: NativeWind 글씨 배율로 연결한다. 배율 = `min((large_text ? 1.3 : 1.0) × PixelRatio.getFontScale(), 2.0)`(SOC-R8).

## 흐름
- 리액션: 낙관적 업데이트 → upsert/delete → 실패하면 되돌린다.
- 신고: insert → 신고한 사람의 로컬 캐시에서 바로 지운다 → 3명이 모이면 트리거가 그룹 전체에서 숨긴다 → 운영자에게 알림이 간다.
- 계정 삭제: 경고와 재확인 → `delete-account` 호출 → 로그아웃 → 로그인 화면

## 엣지 케이스
- 그룹을 나간 사람의 리액션: 남기고 이름 옆에 "(나감)"을 붙인다.
- 탈퇴한 사람의 리액션: 지우고, 집계 수가 줄어든다.
- 계정 삭제 도중 실패해서 일부만 지워진 경우: 다시 시도해도 안전해야 한다(멱등).
- 자동 숨김 뒤 운영자가 문제없다고 판단한 경우: `hidden_contents`에서 지워 복구한다.
- 차단을 해제하면 숨겼던 콘텐츠가 다시 보인다.
- 큰 글씨 상한에 닿았을 때 줄바꿈과 버튼 크기

## 테스트
| 수락 기준 | 방법 |
|---|---|
| SOC-R1 | pgTAP(test:db): 유일 제약, 취소, 6종 외 kind 거부, 한 사람이 여러 종류 |
| SOC-R2 | 없앰(ADR-0035). test:db(`drop-comments.test.ts`): `comments` 테이블이 없고, 댓글 대상 신고는 거부 |
| SOC-R4 | pgTAP(test:db): 다른 그룹 대상에 리액션 거부, select 0행 |
| SOC-R3, R10, R11 | 없앰(ADR-0033). test:db(`remove-care-nudge.test.ts`): 찌르기 표·RPC가 없고 `push_outbox` kind가 nudge·care_*를 거부 |
| SOC-R5, R14 | pgTAP(test:db): 신고 유일 제약, 3명째 신고 시 `hidden_contents` 생성, 숨긴 콘텐츠가 조회에서 빠짐. Jest: 신고 후 캐시 숨김 |
| SOC-R6, R12 | pgTAP(test:db): 차단 대상이 기록·하루 영상·랭킹에서 빠짐, 메시지는 `is_blocked_sender=true`로 남음, 차단당한 쪽 조회는 변화 없음 |
| SOC-R7, R13 | Edge Function 통합 테스트(로컬 Supabase): 삭제 후 기록·영상 0건, 메시지는 `author_deleted`, owner 승계, 챌린지 유지, 두 번 실행해도 안전. 기기 E2E: 삭제 후 다시 로그인하면 새 계정 |
| SOC-R8 | Jest: 배율 계산(상한 2.0). 기기 E2E: 큰 글씨 모드와 OS 최대 글꼴에서 주요 화면이 잘리지 않음 |
| SOC-R9 | 기기 E2E: 로그인·설정에서 링크가 열림 |
