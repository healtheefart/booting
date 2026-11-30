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
