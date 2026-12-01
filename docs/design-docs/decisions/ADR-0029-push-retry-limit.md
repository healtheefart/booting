# ADR-0029: 푸시 티켓 일시 오류는 그 기기만 다시 보내고, 10번이면 포기한다

- 상태: 확정 · 날짜: 2026-12-01 · 관련: [ADR-0017](ADR-0017-push-outbox-queue.md), [ADR-0008](ADR-0008-push-policy.md), 이슈 #87, M5 Task 19

## 맥락
`send-push`는 Expo 묶음 요청이 통째로 실패(5xx·429·네트워크)한 경우만 `unclaim_push`로 행을 되돌렸다(#87).
1. Expo가 200 응답 안에서 기기 하나만 "잠시 뒤 다시"(`MessageRateExceeded`)라고 돌려주면 그 알림은 버려졌다.
2. Expo 장애가 길어지면 같은 행을 1분마다 상한 없이 다시 시도했다.

`push_outbox`는 받는 사람(사용자) 단위 한 행이고, 한 행이 그 사람의 여러 기기로 나간다. 행을 통째로 되돌리면 이미 받은 기기에 또 간다.

## 결정
사람 결정(M5 Task 19 결정 요청, 권장안 A):
1. 티켓 단위 일시 오류(`MessageRateExceeded`)는 **그 기기만** 다시 보낸다. 다른 티켓 오류(`DeviceNotRegistered`는 토큰 삭제, 나머지는 버림)는 그대로다.
2. `push_outbox.attempts`를 두고 `claim_push_batch()`가 행을 잡을 때마다 1 올린다. **10번 시도해도 못 보내면 포기한다**(cron 1분 간격이라 약 10분). `unclaim_push`·`retry_push_devices`는 `attempts`가 10인 행을 되돌리지 않는다.
3. 포기한 행은 claim 때 찍힌 `sent_at`을 그대로 두어 **기존 정리 규칙**(보내고 1일, `media_expiring` 40일)으로 지운다. 새 보관 기간은 없다.

구현 방법(작업자 선택):
- 기기 단위 재시도는 **행에 대상 토큰 목록(`push_outbox.target_tokens text[]`)**을 두는 방법으로 한다. null이면 모든 기기, 값이 있으면 그 기기만이다.
- `send-push`는 티켓 일시 오류가 난 (행, 토큰) 짝을 `retry_push_devices(p_ids, p_tokens)`로 넘긴다. 이 함수가 그 행의 `target_tokens`를 실패한 토큰으로 두고 `sent_at`을 null로 되돌린다.
- 다시 보낼 때 `buildMessages`는 `target_tokens` 가운데 **지금도 `push_tokens`에 있는 기기에만** 메시지를 만든다. 그사이 로그아웃·삭제된 기기에는 가지 않는다.
- 묶음 실패(`unclaim_push`)는 `target_tokens`를 바꾸지 않는다. 기기 재시도 중인 행이 묶음 실패로 되돌아가도 받은 기기에 또 가지 않는다.
- 판단(어느 티켓이 일시 오류인지, 어느 기기에 보낼지)은 `supabase/functions/_shared/expo.ts`·`run.ts`(Jest), 상한·정리는 SQL(`20261123000418_push_retry.sql`, PGlite `test:db`)에 둔다. `send-push/index.ts`는 RPC 연결만 더했다.

## 이유
- **가장 단순하다.** 행 하나가 한 알림이라는 구조(ADR-0018 "행마다 1건")와 시도 횟수, 정리 규칙을 그대로 쓴다. 실패한 기기마다 새 행을 만들면 시도 횟수를 새 행에 옮겨야 하고, `media_expiring` 월 1회 중복 판정 같은 행 단위 규칙이 행 수에 흔들린다.
- **새 데이터 보관이 없다.** `target_tokens`는 서버 `push_tokens`에 이미 있는 값의 복사본이고, service_role만 읽는 표(RLS 켜짐, 정책 없음, 권한 회수)에 있으며 행과 함께 기존 규칙으로 지워진다.
- **receipt 확인은 하지 않는다.** Expo receipt를 나중에 조회하려면 티켓 id를 따로 보관하고 별도 조회 작업이 필요하다. 이번 문제(티켓 응답에 이미 오류가 있음)에는 필요 없다.

## 감수한 것
- 10분 넘는 Expo 장애 때 그 사이 알림은 오지 않는다. 매달 1일 영상 만료 예고(`media_expiring`)가 그런 장애와 겹치면 그달 예고는 빠진다(사람이 알고 정함).
- 시도 횟수는 행 단위다. 기기 하나가 계속 `MessageRateExceeded`이면 그 행은 그 기기 때문에 10번까지 다시 잡힌다(다른 기기는 이미 받았으므로 영향 없음).
- 여전히 최대 1회(at-most-once)다. claim 뒤 Expo에 보내기 전에 함수가 죽으면 그 행은 다시 나가지 않는다(ADR-0017).
