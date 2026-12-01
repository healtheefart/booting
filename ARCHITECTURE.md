# 아키텍처

> 상태: 계획. 코드가 생기면 이 문서를 실제 구조에 맞춰 고친다.

## 한눈에 보기
```
[앱: Expo dev client]
  app/ (Expo Router 화면)
    → src/features/* (기능 모듈: 화면 로직, 훅, 쿼리)
      → src/lib/* (공용: supabase 클라이언트, 푸시, 업로드 대기열, day-key, 딥링크)
      → modules/clip-merger (네이티브 모듈: 기기 안 영상 합치기)
        │
        ▼ HTTPS / Realtime
[Supabase]
  Postgres (RLS, 트리거, view/RPC) · Storage (영상, 썸네일, 사진) · Realtime (채팅)
  Edge Functions (send-push ← push_outbox INSERT 직후 pg_net·pg_cron 1분마다)
        │
        ▼
[Expo Push → APNs / FCM]
```

## 폴더와 책임
| 경로 | 책임 | 넣지 않는 것 |
|---|---|---|
| `app/` | Expo Router 라우트. 화면 배치와 내비게이션만 | 데이터 조회, 비즈니스 로직 |
| `src/features/<기능>/` | 기능별 컴포넌트, 훅, TanStack Query 쿼리/뮤테이션, zod 스키마 | 다른 기능 내부를 직접 import |
| `src/lib/` | 기능과 무관한 공용 코드 | 특정 기능 전용 로직 |
| `modules/clip-merger/` | Expo 네이티브 모듈(iOS Swift, Android Kotlin) | JS 비즈니스 로직 |
| `supabase/migrations/` | 스키마, RLS, 트리거, view/RPC. 서버 규칙의 원본 | 시드 데이터(따로 `supabase/seed.sql`) |
| `supabase/functions/` | Edge Functions(Deno) | 앱에서 할 수 있는 일 |
| `supabase/tests/` | pgTAP/PGlite DB 테스트 | |

기능 모듈: `auth`, `groups`, `chat`, `challenges`(form-builder, dynamic-form), `records`(upload-queue 포함), `reel`, `care`, `social`, `ranking`, `my-records`, `challenge-tab`. [docs/specs/](docs/specs/README.md)의 폴더와 1:1로 대응한다.

## 의존 방향
- `app/` → `src/features/` → `src/lib/`. 거꾸로는 import하지 않는다.
- 기능끼리 필요한 것은 각 기능의 `index.ts`(또는 `index.tsx`)가 공개하는 것만 쓴다.
- M1에서 이 규칙을 ESLint(`import/no-restricted-paths` 등)로 강제한다. 문서로만 지키지 않는다.

## 상태와 데이터
- 서버 데이터는 TanStack Query로 다룬다. 로컬 UI 상태는 Zustand에 둔다. 서버 데이터를 Zustand에 복사하지 않는다.
- 폼은 react-hook-form과 zod로 만든다. 챌린지 입력 폼은 `challenge_fields`에서 zod 스키마를 동적으로 만든다.
- 규칙은 **DB가 최종 판정**한다. values 검증, 기록 제한, 그룹 멤버 확인을 트리거와 RLS에서 한다. 앱 검증은 사용자 편의를 위한 것이다.

## 핵심 흐름
1. **기록**: 카메라 → 2~5초 녹화 → 미리보기 → 동적 폼 → 기기 대기열에 저장("올리는 중") → Storage 업로드 → `records` INSERT(클라이언트가 만든 id, `on conflict do nothing`) → 트리거가 검증(24시간 인정 범위, 제한)하고 채팅에 system 메시지를 넣는다. 재시도 규칙은 [ADR-0009](docs/design-docs/decisions/ADR-0009-offline-upload-queue.md)를 따른다.
2. **하루 영상**: `day_reel` RPC → 서명 URL 목록 → `expo-video` 플레이어 2개를 번갈아 쓰며 미리 불러오기 → 저장/공유 시 `clip-merger`로 mp4를 만든다.
3. **챙겨주기**: 보호자가 보내면 `send_care` RPC가 첫 회차를 `push_outbox`에 넣음 → `send-push` → Expo. 다시 알리기는 pg_cron(1분) → SQL `care_tick()`이 간격이 지난 회차를 `push_outbox`에 넣는다. 받는 사람이 확인하면 `acknowledge_reminder`가 보호자 통보를 `push_outbox`에 넣는다([ADR-0017](docs/design-docs/decisions/ADR-0017-push-outbox-queue.md), M3 계획).
4. **채팅**: `messages`를 Realtime으로 구독한다.
5. **푸시**: DB가 `push_outbox`에 넣음 → INSERT 직후 pg_net과 1분 cron이 `send-push` 호출 → `claim_push_batch` → Expo. 받는 사람 계산(나간 멤버·보낸 사람 제외, 채팅 음소거, M5부터 차단), 받는 사람의 개인 제목·문구, 알림 센터 묶음 표시(`thread_id`)는 SQL 트리거·RPC가 `push_outbox` 행을 넣을 때 정한다. `claim_push_batch()`는 행마다 1건씩 바로 내준다([ADR-0018](docs/design-docs/decisions/ADR-0018-chat-push-immediate.md)). `send-push`는 받는 사람의 모든 `push_tokens`(기기별)로 보내기만 하고, `DeviceNotRegistered` 토큰은 지우며 묶음 일시 오류는 `unclaim_push`로, 티켓 일시 오류(`MessageRateExceeded`)는 그 기기만 `retry_push_devices`로 되돌린다. 시도 10번이면 포기한다([ADR-0029](docs/design-docs/decisions/ADR-0029-push-retry-limit.md)). 앱과 RPC는 Expo를 직접 부르지 않는다([ADR-0008](docs/design-docs/decisions/ADR-0008-push-policy.md)).
6. **정리 작업**: pg_cron이 찍은 지 1년이 지난 영상을 지운다([ADR-0007](docs/design-docs/decisions/ADR-0007-data-retention.md)).

## 시간 기준
- 하루는 **KST 새벽 4시부터 다음 날 새벽 4시까지**다. `day_key`는 서버(DB)에서 `captured_at` 기준으로 계산하고, 앱의 `src/lib/day-key`는 같은 규칙으로 화면 표시에만 쓴다. 두 구현은 같은 테스트 케이스를 공유한다.

## 2차 대비
- `profiles.avatar`(jsonb), `profiles.activity_status`를 1차에서 미리 만든다. 그룹 공간은 Realtime Presence/Broadcast를 쓰며 위치는 DB에 저장하지 않는다([PRD](docs/product/PRD.md) 참고).
