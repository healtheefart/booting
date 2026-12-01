# 08. 상호작용·안전 — 설계
> 상태: 초안(미정 반영 2026-11-10) · 관련 문서: [요구사항](requirements.md)

## 화면
- 기록 카드, 하루 영상 화면(`app/challenge/[id]/reel/[userId]/[day].tsx`), 채팅 메시지에 리액션 바(6종)와 댓글 시트를 붙인다. 댓글 입력란에 글자 수(300)를 보여 주고, 내 댓글에는 삭제 메뉴만 둔다.
- 챌린지 상세의 참여자 목록에 "찌르기" 버튼을 둔다. 오늘 이미 기록한 사람이면 비활성화하고 "오늘 기록함"을 표시한다. 쿨다운 중이면 남은 시간을 보여 준다(SOC-R10).
- 길게 누르기 메뉴: 신고(사유 5종 시트, 기타는 입력란), 차단
- 채팅에서 차단한 사람의 메시지는 접힌 행("차단한 사용자의 메시지")으로 그린다(SOC-R12).
- `app/settings/index.tsx`: 큰 글씨 모드, 차단 목록, 개인정보처리방침, 이용약관, 계정 삭제
- `app/settings/blocked.tsx`, `app/settings/delete-account.tsx`

## 데이터
- 대상 컬럼(`reactions`·`comments` 공통, M4 `20261123000302_reactions_comments.sql`에서 확정):
  - `target_type text check in ('record','day_reel','message')`
  - `record_id`(→ records, on delete cascade), `message_id`(→ messages, on delete cascade), `reel_user_id`(→ profiles, on delete cascade), `reel_challenge_id`(→ challenges, on delete cascade), `reel_day_key date`: 모두 null 허용이고, check 제약으로 `target_type`에 맞는 컬럼만 채운다(record → `record_id`, message → `message_id`, day_reel → `reel_user_id`·`reel_challenge_id`·`reel_day_key`).
  - `group_id not null`(→ groups, on delete cascade): RPC가 대상에서 계산해 넣는다(record → 기록의 챌린지 그룹, message → 메시지 그룹, day_reel → 챌린지 그룹). RLS가 이 값으로 그룹 범위를 판정한다.
  - 하루 영상 대상은 (user_id, challenge_id, day_key) 조합이고, 그 조합에 기록이 1건 이상 있어야 한다.
- `reactions`(id, 대상 컬럼, user_id, kind, created_at)
  - `kind` check: `in ('thumbs_up','heart','clap','fire','laugh','muscle')`(SOC-R1)
  - 유일 제약: `unique nulls not distinct (user_id, kind, target_type, record_id, message_id, reel_user_id, reel_challenge_id, reel_day_key)`
- `comments`(id, 대상 컬럼, user_id nullable(on delete set null), author_deleted, body text check (char_length between 1 and 300), created_at, deleted_at)
  - update 정책은 없다(수정 불가). 삭제는 본인만 `deleted_at`을 채우는 RPC로 한다.
- 두 테이블 모두 select 정책만 둔다(`is_group_member(group_id)`, comments는 `and deleted_at is null`). 쓰기는 RPC(`security definer`, anon 실행 회수)로만 한다.
  - `toggle_reaction(p_target_type, p_target_id, p_reel_user_id, p_reel_challenge_id, p_reel_day_key, p_kind) returns boolean`(true = 켜짐)
  - `add_comment(p_id, …대상, p_body) returns uuid`: body는 trim 후 저장. 같은 `p_id`는 작성자·대상이 같을 때만 기존 id를 돌려주고 다르면 `invalid_comment`.
  - `delete_comment(p_id)`: 작성자가 아니거나 작성자가 없으면(`user_id` null) `not_author`.
  - 오류 코드: `invalid_target`, `not_member`, `invalid_reaction`, `invalid_comment`, `not_author`
- `nudges`(id, from_user_id, to_user_id, challenge_id, created_at) — M2 `20261123000104_nudges.sql`
  - RLS: select는 보낸 사람·받는 사람만. insert·update·delete 정책은 없다(RPC로만).
  - RPC `send_nudge(p_challenge_id, p_to_user_id)`(`security definer`, `search_path` 고정)가 (보낸 사람, 받는 사람) advisory lock을 잡고 아래를 차례로 검사한다(SOC-R3, R10).
    1. 보낸 사람이 그 챌린지 그룹의 현재 멤버이자 참여자인가 → 아니면 `not_participant`
    2. `to <> from`인가 → `nudge_self`
    3. 받는 사람이 현재 멤버이자 참여자인가 → `not_participant`
    4. 예산형이 아닌가 → `nudge_budget`
    5. 오늘(`current_day_key()`)이 챌린지 기간 안인가 → `challenge_not_active`(#4)
    6. 받는 사람이 오늘 그 챌린지 기록이 없는가 → `already_recorded`
    7. 같은 (from, to)의 마지막 찌르기가 1시간 전보다 이후가 아닌가(챌린지와 관계없음, 60분 정각 허용) → `nudge_cooldown`, `detail` = 남은 초(정수 문자열)
    8. 받는 사람이 보낸 사람을 차단했으면 오류 없이 끝내고 `nudges` 행만 넣는다(쿨다운 유지, `push_outbox` 행 없음, 결정 M5-Q2 #19, ADR-0013)
  - 성공하면 `nudges` 1행과 `push_outbox` `kind 'nudge'` 1행(제목 = 그룹 이름, 본문 `'{보낸 닉네임}님이 ''{받는 사람 제목}'' 기록을 기다려요'`, data `{kind:'nudge', challengeId, groupId}`)을 넣는다. 받는 사람 제목은 받는 사람의 `custom_title`, 없으면 `challenges.title`이다(SOC-R11). `chat_muted`는 보지 않는다(CHAT-R10).
  - RPC `nudge_targets(p_challenge_id) returns table(user_id, recorded_today, cooldown_until)`(`security invoker`): 나를 뺀 현재 참여자, 오늘 기록 여부, 내가 그 사람을 다시 찌를 수 있는 시각(지났으면 null). 참여자는 `challenge_participants_public`으로 읽어 현재 멤버가 아니면 0행이고, `custom_title`은 돌려주지 않는다(SOC-R4).
  - 오류 코드: `not_participant`, `nudge_self`, `nudge_budget`, `challenge_not_active`, `already_recorded`, `nudge_cooldown`
- `reports`(id, reporter_id, target_type, target_id, group_id, reason: spam | abuse | sexual | violence | other, detail text check (char_length <= 200), created_at)
  - insert는 본인만, select는 본인이 낸 신고만 할 수 있다. 운영자는 service_role로 본다.
  - 유일 제약 (reporter_id, target_type, target_id): 같은 사람이 두 번 신고해도 한 번으로 센다.
  - insert 트리거: 같은 대상의 서로 다른 신고자가 3명 이상이면 `hidden_contents`(target_type, target_id, hidden_at, reason='auto_report')에 넣는다(SOC-R14).
  - 운영자 알림: insert 트리거가 pg_net으로 Edge Function `notify-operator`를 깨우고, 시크릿 `OPERATOR_USER_ID`(운영자 앱 계정)에게 `push_outbox` 행을 넣어 푸시로 보낸다. 메일은 쓰지 않는다(결정 #21, ADR-0013 덧붙임).
  - 신고한 기록·댓글·메시지는 신고한 사람에게 바로, 계속 숨긴다(`is_hidden_for_me`). 사용자 신고는 숨기지 않는다(결정 #20).
- `hidden_contents`: 기록, 댓글, 메시지 조회 정책이 숨김 대상을 뺀다. 운영자가 지우거나 이용을 제한하면 같은 테이블이나 `user_restrictions`에 남긴다.
- `blocks`(blocker_id, blocked_id, created_at): 한 방향이다.
  - 기록, 하루 영상(`day_reel`), 댓글, 랭킹(`challenge_ranking`) 조회에서 `blocked_id`를 뺀다.
  - 채팅 `messages` 조회는 행을 빼지 않고 view `chat_messages`(security_invoker)가 `is_blocked_sender bool`(보낸 사람, 활동 소식은 기록 주인)을 계산해 돌려준다. 앱은 이 값으로 접힌 행을 그린다. 대화 순서를 지키기 위해서다.
  - 받는 사람이 보낸 사람을 차단했으면 채팅·활동 소식·찌르기·챙겨주기 푸시를 보내지 않는다. `push_outbox`에 보낸 사람 열이 없어 `send-push`가 아니라 받는 사람을 정하는 SQL(`messages_after_insert_push`, `send_nudge`, `care_blocked`)에서 거른다(ADR-0013).
  - 차단당한 사람에게는 어떤 표시도 하지 않는다(SOC-R12).
- RLS: 모든 테이블은 대상의 `group_id`를 따라가 그룹 멤버인지 검사한다(SOC-R4).
- 계정 삭제: Edge Function `delete-account`가 service_role로 아래 순서대로 처리한다. 앱에는 service_role 키를 넣지 않는다. 단계마다 멱등이다(SOC-R7, R13).
  1. owner였던 그룹: 다른 멤버가 있으면 `joined_at`이 가장 이른 멤버에게 owner를 넘기고, 없으면 그룹을 지운다(02-groups와 같은 함수를 쓴다).
  2. 챙겨주기: 본인이 sender나 receiver인 알림과 인스턴스를 지운다.
  3. 기록: 본인 `records`와 Storage의 영상·썸네일을 지운다. 진행률은 다시 계산된다.
  4. 메시지·댓글: `user_id`를 null로 바꾸고 `author_deleted = true`로 표시한다. 앱은 이 값으로 "탈퇴한 사용자"를 보여 준다.
  5. 리액션, 찌르기, 차단, 신고(본인이 낸 것), `push_tokens`, `challenge_participants`, `group_members`를 지운다.
  6. `profiles`와 `auth.users`를 지운다.
  - 본인이 만든 `challenges`는 남긴다. `created_by`는 null로 바꾸고 "탈퇴한 사용자"로 표시한다.
- `profiles.large_text bool`: NativeWind 글씨 배율로 연결한다. 배율 = `min((large_text ? 1.3 : 1.0) × PixelRatio.getFontScale(), 2.0)`(SOC-R8).

## 흐름
- 리액션: 낙관적 업데이트 → upsert/delete → 실패하면 되돌린다.
- 찌르기: `send_nudge` RPC → 성공하면 `push_outbox`를 거쳐 `send-push`가 푸시를 보내고, 대상이 아니거나 쿨다운이면 오류 코드(이미 기록함, 남은 초)를 돌려준다.
- 신고: insert → 신고한 사람의 로컬 캐시에서 바로 지운다 → 3명이 모이면 트리거가 그룹 전체에서 숨긴다 → 운영자에게 알림이 간다.
- 계정 삭제: 경고와 재확인 → `delete-account` 호출 → 로그아웃 → 로그인 화면

## 엣지 케이스
- 하루 영상에 단 댓글: 그날 기록이 나중에 모두 지워진 경우
- 그룹을 나간 사람의 리액션과 댓글: 남기고 이름 옆에 "(나감)"을 붙인다.
- 탈퇴한 사람의 리액션: 지우고, 집계 수가 줄어든다.
- 계정 삭제 도중 실패해서 일부만 지워진 경우: 다시 시도해도 안전해야 한다(멱등).
- 찌르기 쿨다운 경계(정확히 60분), day_key 경계(새벽 4시 직전에 찌르고 4시 이후 다시 찌르기)
- 자동 숨김 뒤 운영자가 문제없다고 판단한 경우: `hidden_contents`에서 지워 복구한다.
- 차단을 해제하면 숨겼던 콘텐츠가 다시 보인다.
- 큰 글씨 상한에 닿았을 때 줄바꿈과 버튼 크기

## 테스트
| 수락 기준 | 방법 |
|---|---|
| SOC-R1 | pgTAP(test:db): 유일 제약, 취소, 6종 외 kind 거부, 한 사람이 여러 종류 |
| SOC-R2, R4 | pgTAP(test:db): 다른 그룹 대상에 댓글·리액션 거부, select 0행, 301자 거부, update 거부 |
| SOC-R3, R10 | pgTAP(test:db): 1시간 안 재요청 거부, 60분 경계, 오늘 이미 기록한 대상·자기 자신 거부, 나를 차단한 대상은 오류 없이 알림만 안 감 |
| SOC-R11 | test:db(`nudges.test.ts`): 찌르기 outbox 본문에 받는 사람 `custom_title`, 없으면 기본 제목 |
| SOC-R5, R14 | pgTAP(test:db): 신고 유일 제약, 3명째 신고 시 `hidden_contents` 생성, 숨긴 콘텐츠가 조회에서 빠짐. Jest: 신고 후 캐시 숨김 |
| SOC-R6, R12 | pgTAP(test:db): 차단 대상이 기록·하루 영상·댓글·랭킹에서 빠짐, 메시지는 `is_blocked_sender=true`로 남음, 차단당한 쪽 조회는 변화 없음 |
| SOC-R7, R13 | Edge Function 통합 테스트(로컬 Supabase): 삭제 후 기록·영상·챙겨주기 0건, 메시지·댓글은 `author_deleted`, owner 승계, 챌린지 유지, 두 번 실행해도 안전. 기기 E2E: 삭제 후 다시 로그인하면 새 계정 |
| SOC-R8 | Jest: 배율 계산(상한 2.0). 기기 E2E: 큰 글씨 모드와 OS 최대 글꼴에서 주요 화면이 잘리지 않음 |
| SOC-R9 | 기기 E2E: 로그인·설정에서 링크가 열림 |
