# ADR-0013: 차단은 차단한 사람의 조회에서만 거른다

- 상태: 확정 · 날짜: 2026-12-01 · 관련: [08-social 요구사항](../../specs/08-social/requirements.md) SOC-R6, R10, R12, [ADR-0017](ADR-0017-push-outbox-queue.md), 결정 M5-Q2(#19), 이슈 #28, #29, #86

## 맥락
차단(SOC-R6)은 차단한 사람에게 상대의 기록·하루 영상·댓글·메시지를 보이지 않게 하고 상대의 찌르기·챙겨주기 푸시를 받지 않게 한다. 차단은 한 방향이고, 차단당한 사람은 차단 사실을 알 수 없어야 한다(SOC-R12). 거르는 곳을 정하지 않으면 화면마다 앱이 따로 거르거나, 반대로 서버 집계를 바꿔 제3자 화면까지 달라질 수 있다. 신고 숨김(SOC-R5, R14, Task 6)도 같은 자리를 쓴다.

## 결정
1. **차단은 차단한 사람의 조회(RLS·RPC)에서만 거르고, 순위·제3자 집계는 거르지 않는다.** 차단당한 사람과 제3자의 조회 결과는 차단 전과 같다.
   - `records` select 정책에 `and not is_blocked_by_me(user_id)`. `day_reel`·`progress_row`는 security invoker라 따라온다.
   - `challenge_progress`는 내가 차단한 참여자 행을 뺀다.
   - `comments` select 정책에 같은 조건(탈퇴한 작성자 `user_id null`은 그대로).
   - 랭킹(`challenge_ranking`)의 차단 제외는 별도 Task(마이그레이션 0417)가 같은 원칙으로 한다.
2. **채팅은 행을 유지한다.** view `chat_messages`(security_invoker, `messages.*` + `is_blocked_sender`)로 읽고, 앱은 `is_blocked_sender`면 "차단한 사용자의 메시지"로 접는다(눌러도 펼치지 않음). 활동 소식(보낸 사람 없음)은 기록 주인으로 판정한다. Realtime은 `messages` 표를 그대로 구독하고, 앱이 내 차단 목록(`my_blocks`)으로 표시를 붙인다. 활동 소식은 앱이 기록 주인을 모르므로 차단한 사람이 있으면 `chat_messages`에서 다시 받는다.
3. **푸시는 받는 사람을 정하는 SQL에서 거른다.** `push_outbox`에는 보낸 사람 열이 없어 `send-push`(TS)에서 거를 수 없다.
   - 채팅·활동 소식: `messages_after_insert_push`가 받는 사람이 보낸 사람(활동 소식은 기록 주인)을 차단했으면 행을 넣지 않는다.
   - 찌르기: `send_nudge` 8단계. 받는 사람이 보낸 사람을 차단했으면 오류 없이 끝나고 `nudges` 행은 넣어 쿨다운·`nudge_targets`가 차단 전과 같으며, `push_outbox` 행만 넣지 않는다(결정 M5-Q2, `nudge_not_allowed`는 쓰지 않음).
   - 챙겨주기: `care_blocked`를 `blocks` 조회로 바꾼다. `care_push_round`만 이 함수를 읽어 받는 사람 푸시만 막고, 회차·미확인 전이·보호자 통보는 차단과 상관없이 같다(#29). 실행 권한 회수는 유지한다(#28).
4. **판정 함수와 권한.** `is_blocked_by_me(uuid)`(authenticated, 정책·view용), `has_blocked(blocker, blocked)`(만든 직후 public·anon·authenticated에서 회수, 내부·service_role용), `blocks`는 select·delete만 본인 행 RLS, 넣기는 `block_user` RPC(지금 속한 그룹에 상대가 있거나 있었어야 함, 아니면 `not_member`, 자기 자신은 `block_self`)로만 한다. `my_blocks()`는 내 행만 돌려준다.

## 이유
- RLS에 넣으면 조회 경로가 늘어나도 빠짐없이 걸러진다(core-beliefs 7). 앱은 표시만 한다.
- 제3자 집계를 바꾸지 않으면 차단당한 사람이 순위·진행률 변화로 차단을 눈치챌 수 없다.
- 채팅에서 행을 빼면 대화 순서와 답장 맥락이 깨지고, 커서 페이지가 비어 보일 수 있다.
- 찌르기를 거부하면(오류) 보낸 사람이 차단을 알게 된다. 조용히 성공 처리하고 쿨다운도 똑같이 둔다.

## 대안
- `send-push`에서 TS 필터로 거르기: 보낸 사람 정보가 outbox에 없어 열을 늘려야 하고, 받는 사람 계산이 두 곳으로 나뉜다. 버림.
- 차단 시 상대의 기록을 그룹 전체 집계에서 빼기: 제3자 화면이 바뀌고 차단 사실이 드러난다. 버림.

## 결과
- 차단한 사람에게는 차단당한 참여자의 진행률 행과 기록이 사라지고, 그 사람을 찌를 수 있는지 표시(`nudge_targets.recorded_today`)는 기록이 보이지 않아 false로 보일 수 있다(실제 판정은 `send_nudge`가 한다).
- 차단·해제 직후 앱은 채팅 캐시를 다시 읽지 않고(보내는 중 메시지 유지) 그 사람의 메시지만 접거나 편다. 활동 소식은 다음 조회에서 맞춰진다.

## 덧붙임: 신고 숨김(2026-12-01, M5 Task 6, SOC-R5, R14, 결정 #20 #21)
- **신고한 사람에게 바로, 계속 숨긴다.** `is_hidden_for_me(type, id)` = 그룹 전체 숨김(`hidden_contents`)이거나 내가 숨김(`report_hides`, 신고한 사람·대상 종류·대상 id만, 사유·내용 없음 — `reports`가 1년 뒤 지워져도 남고 신고한 사람이 탈퇴하면 지움, 2026-12-01 결정). `records`·`comments`·`messages` select 정책에 `and not is_hidden_for_me(...)`를 더한다(마이그레이션 0414). 차단 조건(0413)은 그대로 둔다. 앱을 다시 열어도, 다른 기기에서도 숨는다.
- **차단과 달리 메시지 행을 뺀다.** 신고는 내가 그 내용을 다시 보지 않겠다는 뜻이라 접힌 행으로 남기지 않는다. `chat_messages`(security_invoker)와 Realtime도 `messages` 정책을 따른다.
- **사용자 신고(`user`)는 숨기지 않는다.** 저장하고 운영자에게 알리기만 한다. 그 사람을 보고 싶지 않으면 차단한다.
- **자동 숨김:** 사용자가 아닌 같은 대상을 서로 다른 3명이 신고하면 트리거 `reports_after_insert`가 `hidden_contents`(reason `auto_report`)에 넣어 그룹 전체에서 숨긴다. 같은 대상의 동시 신고는 `report_content`의 advisory lock으로 줄 세운다. 운영자가 행을 지우면 다시 보인다(신고한 사람에게는 계속 숨김).
- **권한:** `reports`는 본인 행 select만, 넣기는 `report_content` RPC로만(대상 그룹의 현재 멤버, 사용자는 `shares_group_with`, 아니면 `not_member`, 잘못된 값은 `invalid_report`). `hidden_contents`는 `revoke all` + 거부 정책(000106 방식)이라 앱은 읽지도 쓰지도 못한다.
- **운영자 알림:** 트리거가 `kick_notify_operator(report_id)`(pg_net·Vault `notify_operator_url`·`notify_operator_secret`, 없으면 건너뜀, service_role만 실행)로 Edge Function `notify-operator`를 깨운다. `notify-operator`는 `isAuthorized`(Bearer `NOTIFY_OPERATOR_SECRET`)로 인증하고 시크릿 `OPERATOR_USER_ID`에게 `push_outbox` 행(`kind 'report'`)을 넣는다. 넣기는 RPC `enqueue_operator_notice`(service_role 전용)가 `reports.notified_at` 표시와 한 트랜잭션으로 하고, 이미 알린 신고면 넣지 않는다. 보내기는 다른 푸시처럼 `send-push`가 한다(ADR-0017). 본문은 대상 종류·사유·접수 시각뿐이다(detail·닉네임·영상 경로·id 없음). 알림 표시가 없는 신고는 cron `retry-operator-notices`(5분마다, `retry_operator_notices`)가 다시 깨운다(#194). 대상은 만든 지 5분 넘고 24시간 이내(SOC-R14 운영자 확인 기한, 그 뒤는 대시보드로 확인)이면서 마지막 시도(`reports.last_notify_attempt_at`, 첫 깨우기 시각 포함)가 없거나 5분 넘은 신고이고, 시도한 적 없는 것·마지막 시도가 오래된 것부터 최대 50건이다. 깨울 때 시도 시각을 찍어 계속 실패하는 신고가 새 신고를 막지 않게 돈다.
- **숨김은 보기만 막는다(2026-12-01 결정):** 콘텐츠 주인은 자기 기록·댓글·메시지를 계속 본다(정책에 `user_id`/`sender_id = auth.uid() or ...`). 진행률·연속 기록·랭킹·기록 제한 숫자는 숨김과 상관없이 센다. `progress_row`·`challenge_streak`(invoker)는 records RLS 결과에 `countable_records`(definer: 같은 그룹 멤버 + 내가 차단하지 않은 사람의 기록, id·day_key·집계 숫자만)를 합쳐(union) 센다 — 차단 동작은 그대로이고, `challenge_ranking`(definer)이 부를 때 결과도 이전과 같다. `progress_row`를 definer로 바꾸면 그 안의 `auth.uid()` 차단 판정이 랭킹 숫자까지 바꾸므로 고르지 않았다. 기록 제한(`records_before_insert`)은 원래 definer라 숨긴 기록도 센다. 하루 영상 클립(`day_reel`)은 콘텐츠라 남에게는 계속 숨긴다.
- **결과:** 숫자에서 빠지는 것은 운영자가 콘텐츠를 지웠을 때뿐이다. 신고한 사람 화면에서는 기록이 안 보여도 진행률 숫자는 그대로라 "보이는 기록 수"와 "진행률 일수"가 다를 수 있다. 깨우기가 실패해도(pg_net 오류·함수 장애) 다음 재알림 때 다시 보낸다. 운영자는 Supabase 대시보드의 `reports`(`notified_at`이 비어 있으면 아직 못 알린 신고)로도 확인한다.
