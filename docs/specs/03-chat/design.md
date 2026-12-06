# 03. 그룹 채팅 — 설계
> 관련 문서: [요구사항](requirements.md) · [보안](../../SECURITY.md)

## 화면
| 경로 | 내용 | 깊이 | 기준 |
|---|---|---|---|
| `app/group/[id]/index.tsx`의 [채팅] 구분(02-groups) | 메시지 목록(역순 가상화 리스트), 입력창, 사진 버튼, OS 알림 꺼짐 안내 | 2 | CHAT-R1~R6, R9, R10, R12 |
| `app/(modals)/group-info/[id].tsx`(02-groups) | "채팅 알림" 켜기/끄기 스위치 | 모달 | CHAT-R10 |
| `app/(tabs)/groups/index.tsx`(02-groups) | 그룹별 안 읽은 메시지 수 배지 | 1 | CHAT-R12 |

컴포넌트: `src/features/chat/` (`MessageList`, `MessageBubble`, `SystemMessage`, `Composer`, `useChatMessages`, `useSendMessage`, `useChatRealtime`)

## 데이터
**`messages`**
| 컬럼 | 타입 | 비고 |
|---|---|---|
| `id` | uuid PK | 클라이언트가 만들어 보낸다(중복 방지, CHAT-R2) |
| `group_id` | uuid not null | → groups, on delete cascade |
| `sender_id` | uuid null | system이면 null |
| `type` | text check in ('text','image','system') | |
| `body` | text null | text: 본문, system: 표시 문구 |
| `image_path` | text null | image일 때 Storage 경로 |
| `ref_id` | uuid null | system이 가리키는 대상(기록 등) |
| `ref_type` | text null | `record`, `day_reel`, `member` 등 이동 대상 구분 |
| `created_at` | timestamptz default now() | |

- check: text면 `body`가 비어 있지 않고 `char_length(body) <= 1000`, image면 `image_path` not null.

**`group_members` 추가 컬럼**(테이블은 02-groups)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| `last_read_at` | timestamptz default now() | 안 읽은 수 계산 기준(CHAT-R12) |
| `chat_muted` | boolean default false | 채팅 메시지 푸시만 끔(CHAT-R10). 활동 소식은 CHAT-R18의 따로 된 설정을 본다(2026-12-03, ADR-0034, 구현은 `docs/superpowers/plans/2026-12-03-activity-mute.md`) |

- 본인 행의 이 두 컬럼만 update 가능(RLS 컬럼 권한 또는 RPC `mark_read(gid)`, `set_chat_muted(gid, bool)`).
- 안 읽은 수: RPC `unread_counts()` → 내 현재 그룹마다 `count(*) from messages where group_id = g and created_at > last_read_at and (sender_id is distinct from auth.uid())`. 인덱스 `(group_id, created_at)`를 쓴다. 99 초과는 앱에서 "99+"로 표시.

**`push_outbox`**(모든 푸시의 발송 대기열, ADR-0008·0017. 채팅·활동 소식은 바로 보내고 그룹별 묶음 표시만 단다 CHAT-R11, ADR-0018)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| `id` | bigserial PK | |
| `user_id` | uuid not null | 받는 사람 → profiles cascade |
| `group_id` | uuid null | → groups cascade. `media_expiring`은 null |
| `kind` | text check in ('chat','activity','media_expiring','report') | 찌르기·챙겨주기 종류는 없앴다(ADR-0033) |
| `message_id` | uuid null | → messages cascade |
| `title` | text not null | 푸시 제목(SQL이 계산) |
| `body` | text not null | 푸시 본문(SQL이 계산) |
| `data` | jsonb not null | 앱 이동용 payload(`kind`, `groupId`, `messageId` 등) |
| `thread_id` | text null | 알림 센터 묶음 표시. `chat`·`activity`는 `'group:' \|\| group_id`, 그 밖은 null. Expo `threadId`로 보낸다 |
| `created_at` | timestamptz default `app_now()` | |
| `sent_at` | timestamptz null | `claim_push_batch`가 찍는다 |
| `attempts` | int not null default 0 | 시도 횟수. `claim_push_batch`가 잡을 때마다 1 올린다. 10번이면 포기(#87, ADR-0029, `20261123000418_push_retry.sql`) |
| `target_tokens` | text[] null | 티켓 일시 오류로 다시 보낼 기기 토큰. null이면 받는 사람의 모든 기기(ADR-0029) |

- 앱에서 접근 불가: RLS on, 정책 없음, 표·시퀀스 권한을 `anon`·`authenticated`에서 회수(service_role만). 인덱스 `(sent_at) where sent_at is null`.
- 문구 계산(마이그레이션 `20261123000103_push_outbox.sql`):
  - `chat`: title = 그룹 이름, body = `'{보낸 닉네임}: ' || push_preview(body)`(줄바꿈·탭을 공백 하나로 바꾸고 trim한 뒤 100자 넘으면 100자 + `…`), data `{kind:'chat', groupId}`
  - `activity`: title = 그룹 이름, body = `'{기록한 닉네임}님이 ''{receiver_title}'' 기록을 남겼어요'`, data `{kind:'activity', groupId, messageId, challengeId, userId, dayKey}`(기록의 challenge_id·user_id·day_key, 알림을 누르면 그 하루 영상으로 감, #6·ADR-0024, `20261123000108_activity_push_data.sql`). `receiver_title(challenge_id, user_id)` = 받는 사람의 `custom_title`, 없으면(참여자가 아니어도) 기본 제목(CHAT-R14)
- 받기 `claim_push_batch()`(service_role만) → `(user_id, title, body, data, thread_id, outbox_ids)`: 미발송 행을 `for update skip locked`로 잡아(호출 전체도 advisory lock으로 줄 세움) **행마다 1건씩 그대로** 돌려준다. 모아 두거나 합치지 않는다(CHAT-R11, ADR-0018). 돌려준 행은 `sent_at = app_now()`. 보낸 지 1일 지난 행은 같은 호출에서 지운다(`media_expiring`은 월 1회 중복 판정용으로 40일).
- `unclaim_push(ids)`(service_role만): Expo 묶음 일시 오류(5xx·429·네트워크)로 못 보낸 행의 `sent_at`을 null로 되돌린다. `target_tokens`는 그대로 둔다.
- `retry_push_devices(ids, tokens)`(service_role만): 티켓 단위 일시 오류(`MessageRateExceeded`)가 난 (행, 기기) 짝을 받아, 그 행의 `target_tokens`를 그 기기들로 두고 `sent_at`을 null로 되돌린다. 이미 받은 기기에는 다시 가지 않는다. `send-push`는 `target_tokens` 가운데 지금도 `push_tokens`에 있는 기기에만 보낸다.
- 재시도 상한(ADR-0029): `attempts`가 10인 행은 두 함수 모두 되돌리지 않는다. 그 행은 claim 때 찍힌 `sent_at`을 그대로 두어 위의 정리 규칙(1일, `media_expiring` 40일)으로 지워진다. `claim_push_batch()`는 `target_tokens`도 돌려준다.
- 깨우기: `push_outbox` 문 트리거가 `kick_send_push()`를 부른다. `pg_net`(`net.http_post`)과 Vault(`send_push_url`, `send_push_secret`)가 있을 때만 `send-push`를 `Authorization: Bearer <secret>`으로 부르고, 없으면(PGlite·로컬) 아무것도 하지 않는다. 깨우기가 실패해도 쓰기를 막지 않는다(경고에 SQLSTATE만 남김).

**`messages` 인덱스와 RLS**
- 인덱스: `(group_id, created_at desc, id)` — 페이지네이션과 재동기화용.
- **RLS**
  - select: `is_group_member(group_id)`
  - insert: `is_group_member(group_id) and sender_id = auth.uid() and type in ('text','image')`. image면 `body is null`이고 `image_path = group_id || '/' || id || '.jpg'`, text면 `image_path is null`(M5, `20261123000416_chat_images.sql`). 컬럼 권한은 `id, group_id, sender_id, type, body, image_path`
  - update/delete: 불가
  - system 메시지는 security definer 트리거·RPC(02-groups의 `accept_invite`, `leave_group`, 05-records의 기록 트리거)만 넣는다.
- **Storage**: 버킷 `chat-images`(비공개), 경로 `{group_id}/{message_id}.jpg`. 정책: 경로의 첫 폴더 `group_id`에 대해 `is_group_member`가 참일 때만 읽기·쓰기 가능. 올리기는 `owner = auth.uid()`이고 경로가 `{uuid}/{uuid}.jpg`일 때만. 2MB, `image/jpeg`만. update·delete 정책은 없다(덮어쓰기 금지, 올리기는 upsert 없이 하고 이미 있으면(409) 성공으로 본다). 그룹이 지워지면 `delete_group_rows`가 `chat-images`의 `{group_id}/` 접두사도 정리 예약한다(GRP-R14, CHAT-R13).
- **Realtime**: `messages`를 `supabase_realtime` publication에 추가한다. 채널은 `group:{id}:messages:{마운트마다 고유값}`(같은 topic이면 realtime-js가 채널을 공유해 한쪽 해제가 다른 쪽 구독을 끊으므로), 필터는 `group_id=eq.{id}`. Postgres Changes도 RLS를 따르므로 비멤버는 이벤트를 받지 못한다.
- **푸시**: `messages` INSERT 트리거 `messages_after_insert_push`(security definer)가 `type = 'text'` 또는 `'image'`(M5, 본문 `닉네임: 사진을 보냈어요`)이면 받는 사람(현재 멤버 − 보낸 사람 − `chat_muted`), `type = 'system' and system_kind = 'activity'`(기록 소식, `ref_type = 'record'`)이면 받는 사람(현재 멤버 − 기록한 사람 − `chat_muted`)마다 `push_outbox` 행을 넣는다. 차단 관계 제외는 M5(08-social 규칙)가 더한다. → Edge Function `send-push`가 `claim_push_batch()`로 받아 보낸다.
  - 묶음 표시: 메시지마다 바로 보내고, 같은 그룹 푸시에 같은 `threadId`를 달아 알림 센터가 그룹별로 모아 보여 준다(CHAT-R11). iOS는 `aps.thread-id`로 묶인다. Android는 Expo 문서상 data 알림을 `expo-notifications` 58.1.1 이상으로 띄울 때만 `threadId`가 적용되고, 앱이 꺼져 있어 FCM이 직접 띄우는 알림에는 적용되지 않는다. 그 경우에도 Android는 같은 앱 알림을 OS가 자동으로 모아 보여 준다. 기기 E2E에서 확인한다(M2 Task 13). pg_cron 1분 호출은 깨우기가 실패한 행을 보내는 예비 경로다.
  - 발송 주소는 받는 사람의 모든 `push_tokens`(01-auth). payload `data: { kind: 'chat', groupId }`.
  - 활동 소식 문구의 챌린지 이름은 받는 사람의 `custom_title`이 있으면 그것을 쓴다(CHAT-R14).
  - 챙겨주기와 찌르기는 없앴다(ADR-0033). 챌린지 알림과 쪽지도 `chat_muted`를 보지 않는다(CHAT-R10).
  - 2026-12-03부터 활동 소식은 `chat_muted`가 아니라 활동 소식 알림 설정(그룹별 + 내 설정, 둘 다 켜져야 보냄)을 본다(CHAT-R18, ADR-0034).

**안내 메시지 푸시 제외**: `messages`에 `system_kind`(`activity` | `notice`)를 둔다. `push_outbox`에는 `type = text`(M5부터 `image`도)이거나 `system_kind = activity`인 메시지만 넣는다. 입장·나가기·방장 변경·챌린지 만듦(`notice`)은 행을 넣지 않는다(CHAT-R15).


## 흐름
1. **보내기**: `uuid` 생성 → TanStack Query 캐시에 `pending` 상태로 추가 → INSERT → 성공하면 `sent`, 실패하면 `failed`. 다시 보내기는 같은 id로 INSERT하고, 중복 키 오류는 성공으로 본다.
2. **사진**: `expo-image-picker` → `expo-image-manipulator`로 줄이기 → 낙관적 표시(로컬 URI) → Storage 업로드 → INSERT. 업로드 실패도 `failed`로 처리한다.
3. **수신**: 화면이 열리면 최근 N개를 조회한다 → Realtime 구독 → INSERT 이벤트를 캐시 앞에 넣는다(이미 있는 id면 무시). 화면을 떠나면 구독을 해제한다.
4. **재동기화**: AppState active 또는 채널 `SUBSCRIBED` 재진입 시, 캐시의 최신 `created_at` 이후 메시지를 조회해 합친다.
5. **이전 페이지**: `useInfiniteQuery`, 커서는 `(created_at, id)`.
6. **system 메시지 이동**: `ref_type`별로 경로를 정한다. `record`는 그 기록의 하루 영상(`/challenge/{id}/reel/{userId}/{day}`, 깊이 3), `day_reel`은 `challenge/[id]/reel/[userId]/[day]`.
7. **푸시 억제**: 현재 보고 있는 그룹 id를 Zustand에 두고, `Notifications.setNotificationHandler`에서 `kind = chat`이면서 같은 그룹이면 표시하지 않는다.
8. **읽음 갱신**: 채팅 화면이 열릴 때와 보는 중 새 메시지를 받을 때(최대 5초에 한 번으로 줄여서) `mark_read(gid)`를 부른다 → 그룹 목록의 `unread_counts` 쿼리를 무효화한다(CHAT-R12).
9. **알림 끄기**: 그룹 정보의 스위치 → `set_chat_muted`. 앱 시작 시 `Notifications.getPermissionsAsync()`가 거부면 안내 배너를 보여 주고 `Linking.openSettings()`로 보낸다(CHAT-R10).
10. **사진 크기**: `expo-image-manipulator`로 긴 변 1600px, JPEG 품질 0.8 정도로 줄인다(CHAT-R5). resize에는 긴 변 하나만 넘겨 비율은 manipulator가 지키게 한다(EXIF 회전이 다른 기기에서 찌그러짐 방지).

## 엣지 케이스
- Realtime 이벤트가 내 낙관적 메시지보다 먼저 도착하면, 같은 id로 합쳐서 중복 표시하지 않는다.
- 줄인 사진이 2MB(버킷 상한)를 넘으면 품질 0.6 → 0.4로 다시 저장한다. 그래도 넘으면 올리지 않고 실패 표시와 함께 '사진이 너무 커서 보낼 수 없어요' 한 줄을 보여 주고, [다시 보내기]는 숨기고 [삭제]만 남긴다(#195, 사람 결정).
- 사진 업로드는 성공했는데 INSERT가 실패하면 Storage에 고아 파일이 남는다. 다시 보내기는 업로드를 건너뛰고 INSERT만 한다. 고아 파일 정리는 tech-debt로 둔다.
- 그룹을 나간 뒤 남은 구독 이벤트는 RLS 때문에 오지 않는다. 화면이 열려 있으면 02-groups의 "멤버 아님" 안내로 바꾼다.
- 멤버 30명 그룹에서 동시에 메시지가 몰리면 받는 사람에게 메시지 수만큼 푸시가 간다. 알림 센터에서 그 그룹 묶음 하나로 모여 보인다(CHAT-R11). 너무 많으면 그룹 채팅 알림 끄기(CHAT-R10)로 줄인다.
- 채팅 알림을 끈 사람도 배지는 계속 늘어난다. 알림만 끄는 것이다.
- 여러 기기를 쓰는 사람은 한 기기에서 읽어도 다른 기기의 배지가 `last_read_at` 기준이라 같이 줄어든다.
- OS 알림이 꺼진 사람에게는 푸시가 가지 않는다. 앱은 끄는 것을 막을 수 없고 안내만 한다.
- 아주 긴 단어나 링크는 말풍선이 넘치지 않게 줄바꿈한다(큰 글씨 모드 포함).

## 테스트
| 대상 | 방법 | 기준 |
|---|---|---|
| 낙관적 추가·실패·다시 보내기, id 기준 병합 | Jest | CHAT-R1, R2, R3 |
| 재동기화 커서 계산, 페이지네이션 커서 | Jest | CHAT-R3, R4 |
| system 메시지 `ref_type` → 경로 매핑 | Jest | CHAT-R6 |
| 포그라운드 푸시 억제 판단 | Jest | CHAT-R8 |
| 안 읽은 수 표시(99+), 읽음 갱신 쓰로틀 | Jest | CHAT-R12 |
| 사진 리사이즈 크기 계산(긴 변 1600px) | Jest | CHAT-R5 |
| messages RLS: 비멤버 조회·쓰기 불가, 타인 `sender_id`·`system` 삽입 불가, 수정·삭제 불가 | pgTAP | CHAT-R7 |
| 빈 메시지·1,001자·image without path 거부 | pgTAP | CHAT-R1, R5 |
| `push_outbox` 대상 계산: 보낸 사람·`chat_muted`·나간 멤버 제외, 활동 소식 포함 | pgTAP | CHAT-R8, R10, R14 |
| 활동 소식 대상 계산: 그룹 활동 소식 알림 끔·내 설정 활동 소식 알림 끔 제외, `chat_muted`만 켠 사람은 받음, 옮기기 때 `chat_muted = true` 행은 활동 소식도 꺼짐 | pgTAP | CHAT-R18 |
| 바로 발송(모아 두지 않음), 같은 그룹 같은 `thread_id` → Expo `threadId` | test:db + Edge Function 단위 테스트 | CHAT-R11 |
| `unread_counts`, `mark_read`, 본인 행 컬럼만 수정 가능 | pgTAP | CHAT-R12 |
| 그룹 삭제 시 messages cascade | pgTAP | CHAT-R13 |
| `chat-images` Storage 정책 | pgTAP | CHAT-R5, R7 |
| 기기 2대 실시간 송수신, 비행기 모드 후 재동기화, 사진 전송, 푸시 수신과 탭 이동 | 기기 E2E | CHAT-R1, R3, R5, R8 |
| 큰 글씨 모드 말풍선, VoiceOver/TalkBack 레이블 | 기기 E2E | CHAT-R9 |
| 채팅 알림 끄기 후 채팅 푸시는 안 오고 챌린지 알림 푸시는 옴 | 기기 E2E | CHAT-R10 |
| 메시지 5개를 연달아 보내면 바로 5건이 오고 알림 센터에서 그룹 하나로 모여 보임(iOS·Android) | 기기 E2E | CHAT-R11 |
| 그룹 목록 배지 증가와 채팅 열면 0 | 기기 E2E | CHAT-R12 |
