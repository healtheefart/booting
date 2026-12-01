# ADR-0017: 모든 푸시는 DB push_outbox 대기열을 거친다

- 상태: 확정
- 날짜: 2026-11-23

## 맥락
[ADR-0008](ADR-0008-push-policy.md)은 종류별 푸시 규칙(채팅 알림 끄기, 묶음, 받는 사람 기준 제목, 차단)을 정했다. 이 규칙을 어디서 계산할지 정해야 했다. Edge Function에서 계산하면 멤버·음소거·개인 제목을 다시 조회해야 하고, PGlite `test:db`로 검증할 수 없으며, webhook과 cron이 동시에 부를 때 중복 발송을 막기 어렵다.

## 결정
- 모든 푸시(채팅, 활동 소식, 찌르기, 영상 만료 예고, M3에서 더할 챙겨주기 반복 알림과 보호자·받는 사람 통보)는 DB 표 `push_outbox`에 받는 사람별 한 행으로 넣는다.
- 대상(현재 멤버 − 보낸 사람 − `chat_muted`, M5에서 차단 제외), 제목·본문(받는 사람의 `custom_title`, 미리보기 100자), 알림 센터 묶음 표시(`thread_id`)는 SQL에서 계산한다. 행을 넣는 것은 트리거(`messages_after_insert_push` 등)와 RPC이고, 보낼 것 고르기는 `claim_push_batch()`가 한다.
- Edge Function `send-push`는 `claim_push_batch()`로 받은 행을 Expo Push로 보내기만 한다. 규칙을 계산하지 않는다. 죽은 토큰 삭제와 일시 오류 행 되돌리기(`unclaim_push`)만 한다.
- `send-push`는 outbox INSERT 직후(문 트리거 → `kick_send_push()` → pg_net)와 pg_cron 1분마다 불린다.

## 이유
- **DB가 최종 판정한다(core-beliefs 7).** 누가 어떤 문구로 받는지가 RLS·트리거와 같은 곳에 있다.
- **테스트할 수 있다.** 대상·음소거·묶음·제목을 PGlite `test:db`로 모두 검증한다. Edge Function은 얇은 셸과 Jest 순수 모듈만 남는다.
- **동시 실행에 안전하다.** `claim_push_batch()`가 advisory lock과 `for update skip locked`로 행을 잡고 `sent_at`을 찍으므로 webhook과 cron이 함께 불러도 같은 행이 두 번 나가지 않는다.

## 대안
- `send-push`가 메시지마다 대상·규칙을 계산: 위 세 가지를 모두 잃는다.
- Database Webhook으로 메시지 행을 그대로 넘김: 묶음 상태를 Edge Function이 따로 들고 있어야 한다.

## 감수한 것
- **최대 1회(at-most-once) 발송.** claim이 `sent_at`을 찍은 뒤 `send-push`가 Expo에 보내기 전에 죽으면 그 푸시는 다시 나가지 않는다. Expo가 일시 오류를 돌려준 경우만 `unclaim_push`로 되돌린다. 2026-12-01 [ADR-0029](ADR-0029-push-retry-limit.md): 티켓 단위 일시 오류는 그 기기만 다시 보내고, 시도 10번이면 포기한다.
- ~~묶음은 최대 약 2분 늦을 수 있다.~~ 2026-11-24 [ADR-0018](ADR-0018-chat-push-immediate.md)로 서버 묶음을 없애 이 지연은 사라졌다.
- **메시지마다 Edge Function 깨우기 호출.** outbox INSERT 문마다 `send-push`를 한 번 부른다(받는 사람이 여럿이어도 문 트리거라 한 번). 보낼 것이 없으면 빈 claim으로 끝난다.

## 결과
- 새 푸시 종류는 `push_outbox.kind` check에 값을 더하고, 행을 넣는 SQL을 쓴다(`claim_push_batch`는 종류와 관계없이 행마다 1건). 챙겨주기(M3)도 반복 알림과 통보를 모두 이 표에 넣는다. 그래서 챙겨주기 전용 Edge Function(`dispatch-reminders`)은 두지 않고, pg_cron이 SQL `care_tick()`을 직접 부른다(2026-11-24 사용자 결정). 앱과 다른 Edge Function은 Expo를 직접 부르지 않는다.
- ADR-0008의 규칙은 그대로이고, 적용 위치만 이 ADR이 정한다.
