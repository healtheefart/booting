# 05. 기록 — 설계
> 상태: 초안 · 관련 문서: [요구사항](requirements.md) · [ARCHITECTURE](../../../ARCHITECTURE.md)

## 화면
| 경로 | 내용 | 깊이 | 수락 기준 |
|---|---|---|---|
| `app/(modals)/record/[challengeId].tsx` ① 촬영 | 카메라 화면: 한 번 누르면 3초 녹화, 버튼 둘레 진행 표시, 권한 안내, 전후면 전환, 플래시 | 모달 | REC-R1~R3, R15 |
| 같은 모달 ② 미리보기 | 반복 재생 미리보기, 다시 찍기, 다음 | 모달 | REC-R4 |
| 같은 모달 ③ 입력 폼 | 동적 입력 폼, 저장 | 모달 | REC-R5, R6 |
| (공통 컴포넌트) 기록 카드 | "올리는 중" 표시, 실패 시 "다시 시도/삭제", 내 기록이면 "삭제" 메뉴 | - | REC-R12, R14 |

- 깊이는 탭 → 목록 → 상세 최대 3단계로 센다(core-beliefs 16, 모달은 세지 않음). 촬영 → 미리보기 → 입력 폼은 모달 하나 안에서 단계를 바꾸고, 저장하면 모달을 닫고 연 화면으로 돌아간다.
- 들어오는 곳: 챌린지 탭 카드의 [기록하기](앱을 연 뒤 1번 누름, CTAB-R4), 챌린지 상세의 기록하기 버튼.

- 촬영은 `react-native-vision-camera`로 한다. 해상도 1280×720, 비트레이트 약 2Mbps, 오디오를 켠다.
- 전후면 전환은 `device` 선택(front/back)이고, 마지막 방향은 Zustand persist(로컬)로 기억한다. 플래시는 후면일 때 `torch`를 켜고 끄며, 전면에서는 버튼을 숨긴다(REC-R15).
- 녹화 시간은 앱에서 잰다. 누른 뒤 3초(`RECORD_MS`)가 되면 `stopRecording()`을 호출한다. 3초 전에 끊기거나(취소·백그라운드·녹화기가 스스로 끝냄) 결과 `duration`이 2500ms 미만이면 파일을 지우고 "다시 찍어 주세요"를 알린다. 3500ms를 넘으면 3500으로 맞춘다.
- 동적 폼은 `src/features/challenges/dynamic-form/`에 둔다. `buildZodSchema(fields)`가 항목 정의로 zod 스키마를 만들고, react-hook-form이 그 스키마로 검증한다.
  - number → `z.coerce.number()`, text → `z.string().max(…)`, select → `z.enum(options)`, boolean → `z.boolean()`
  - required가 false면 `.optional()`을 붙인다.

## 데이터
**`records`**
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | uuid pk | **클라이언트가 만든다**(중복 방지 키) |
| challenge_id | uuid fk | |
| user_id | uuid fk, default `auth.uid()` | |
| video_path, thumb_path | text null | 버킷 `records` 안의 경로 `{group_id}/{challenge_id}/{id}.mp4`, `.jpg`(첫 폴더가 `group_id`라 Storage 정책이 멤버 여부를 본다). 보관 기간이 지나 지우면 null |
| media_expired_at | timestamptz null | 영상 파일을 지운 시각(REC-R16) |
| duration_ms | int check 2500~3500(3초 자동 정지의 오차 여유) | |
| captured_at | timestamptz | |
| day_key | date | 트리거가 계산 |
| values | jsonb | `{field_key: value}` |
| created_at | timestamptz | |

**트리거 `records_before_insert`** (`security definer`, `search_path` 고정)
0. `captured_at < now() - interval '24 hours'`이거나 `captured_at > now() + interval '5 minutes'`이면 예외(`record_too_old`, `record_in_future`)를 던진다(REC-R13). 앱은 이 코드를 영구 실패로 본다.
1. 기록자가 참여자인지, `captured_at`이 기간 안인지, 챌린지가 종료되지 않았는지 확인한다(REC-R7, CHL-R17).
2. `day_key = ((captured_at at time zone 'Asia/Seoul') - interval '4 hours')::date`(REC-R8).
3. `values`를 `challenge_fields`와 비교한다. 필수 누락, 형식 불일치, 선택지 밖 값, 정의에 없는 key가 있으면 예외를 던진다(REC-R7).
4. `record_limit` 검사: `per_day`면 같은 day_key의 기록 수, `interval`이면 직전 기록과의 간격을 본다. 하루 30개 상한도 본다. 같은 사용자·챌린지에 advisory lock을 걸어 동시 INSERT 경쟁을 막는다(REC-R7, CHL-R5).

3-1. 예산형 집계 항목이 0보다 작으면, 짧은 텍스트가 100자를 넘으면 거부한다(CHL-R18).

3-2. `video_path = {group_id}/{challenge_id}/{id}.mp4`, `thumb_path = {group_id}/{challenge_id}/{id}.jpg`이고 둘 다 not null이어야 한다. 아니면 `invalid_media_path`(영구 실패). `storage.objects`에 파일이 있는지는 보지 않는다. 앱은 업로드를 마친 뒤 INSERT한다.

같은 id가 이미 있으면 검사를 건너뛴다(on conflict do nothing이 무시, REC-R6). 이 확인은 처음에 한 번, 4단계 advisory lock을 잡은 뒤에 한 번 더 한다. 같은 id가 동시에 재시도될 때 둘째 요청이 `record_limit_reached`를 받지 않게 하려는 것이다.

**트리거 `records_after_insert`**: `messages`에 system 메시지를 넣고(`ref_id` = 기록 id), `profiles.activity_status = {challenge_id, captured_at}`로 갱신한다(REC-R9, R10).

**RPC `delete_record(id)`** (본인만): 기록 행 삭제 → 같은 `ref_id`의 system 메시지 삭제 → 영상·썸네일 경로를 `storage_deletions`에 넣는다. 진행률은 view라서 자동으로 다시 계산된다. 앱은 진행률, 하루 영상, 채팅, 내 기록 쿼리를 무효화한다(REC-R12).

**보관 작업 `expire_record_media`** (pg_cron, 하루 1회): `captured_at < now() - interval '1 year'`이고 `media_expired_at is null`인 기록의 파일 경로를 `storage_deletions`에 넣고, `video_path`·`thumb_path`를 null로, `media_expired_at`을 now()로 바꾼다. 실제 파일 삭제는 `storage_deletions`를 처리하는 Edge Function이 한다(REC-R16).

**RLS**
- select: 같은 그룹 멤버만(REC-R11)
- insert: 본인만. 단, `on conflict (id) do nothing`으로 재시도를 안전하게 한다(REC-R6).
- update: 모두 거부(입력값·영상 수정 불가). `media_expired_at` 갱신은 security definer 작업만 한다(REC-R12, R16).
- delete: `user_id = auth.uid()`만, RPC `delete_record`로(REC-R12).
- Storage 버킷 `records`: 비공개. 경로 `{group_id}/{challenge_id}/{record_id}.mp4|.jpg`의 첫 폴더(`group_id`)로 멤버 여부를 확인한다. select는 그룹 멤버, insert는 멤버이고 `owner = auth.uid()`, insert는 경로 전체가 `{uuid}/{uuid}/{uuid}.mp4|.jpg`이고 둘째 폴더가 첫 폴더 그룹의 챌린지여야 한다(`records_object_path_ok`). update(재시도 덮어쓰기)는 본인이 올린 파일이고 그 경로를 가리키는 `records` 행이 아직 없을 때만이다(`record_media_saved`, REC-R6, R12). 버킷 상한은 6MB, `video/mp4`·`image/jpeg`. 조회는 서명 URL로 한다(REC-R11).

**만료 예고 `notify_media_expiring() returns int`** (pg_cron, 매달 1일 10:00 KST = `0 1 1 * *` UTC, service_role만): `media_expired_at is null and video_path is not null`이고 `captured_at + 1년 <= app_now() + 30일`인 기록을 사용자별로 세어(n) `push_outbox`에 `kind 'media_expiring'`, `group_id null`, title `'부팅'`, body `'영상 {n}개가 곧 사라져요. 필요하면 저장해 주세요'`, data `{kind:'media_expiring', dayKey: 가장 이른 day_key}` 1행을 넣고, `send-push`가 보낸다(03-chat `push_outbox`). 같은 사용자에게 이번 KST 달에 만든 `media_expiring` 행이 있으면 건너뛴다(그래서 이 종류는 보낸 뒤에도 40일 남겨 둔다). 반환값은 넣은 행 수. 그룹을 나갔어도 본인 영상이면 보내고, `chat_muted`와 무관하다. 이 푸시는 ADR-0008의 끌 수 없는 종류에 넣지 않고 시스템 알림으로 본다(REC-R17).


## 흐름
1. 카메라 화면에서 촬영 버튼을 한 번 누르면 3초 동안 녹화하고 저절로 멈춘다. 3초 전에 끊기면 버리고 다시 찍으라고 알린다.
2. 미리보기에서 다시 찍거나 다음으로 넘어간다.
3. 입력 폼을 채우고 저장한다.
4. `upload-queue`(`src/lib/upload-queue`)에 작업을 넣는다. 작업에는 `{id: uuid, 파일 경로, values, captured_at, attempts, state}`를 담고, 영상 파일은 앱 문서 폴더로 옮겨 기기 저장소에 영속화한다. 그다음 상세 화면으로 돌아가고, 기록 카드는 "올리는 중"으로 보인다(REC-R6).
5. 큐 작업 순서: 썸네일 생성 → 영상 업로드(이미 있으면 덮어쓰기 허용) → 썸네일 업로드 → `records` INSERT(on conflict do nothing) → 로컬 파일 삭제. 업로드는 일반 Storage 업로드를 쓰고 TUS는 쓰지 않는다.
6. 재시도 규칙(REC-R14, [ADR-0009](../../design-docs/decisions/ADR-0009-offline-upload-queue.md)):
   - 실패 분류: 네트워크 오류·5xx·408·429는 **일시 실패**, 트리거 예외(values, 기록 제한, 기간 밖, `record_too_old`, `record_in_future`)와 그 밖의 4xx는 **영구 실패**.
   - 일시 실패: `delay = random(0, min(15분, 1초 × 2^attempts))`(full jitter). `Retry-After` 헤더가 있으면 그 값을 쓴다.
   - 오프라인(NetInfo `isConnected=false`)이면 타이머를 멈추고 `attempts`를 올리지 않는다.
   - 트리거: 앱이 앞으로 옴(AppState `active`), 네트워크 복구(NetInfo), 앱 시작. 백그라운드 작업은 쓰지 않는다.
   - 온라인에서 `attempts`가 10에 도달하면 `state = 'stalled'`로 두고 "다시 시도/삭제"를 보여 준다. "다시 시도"는 `attempts`를 0으로 되돌린다.
   - 영구 실패: `state = 'rejected'`로 두고 이유 문구와 "삭제" 버튼을 보여 준다.
7. INSERT가 성공하면 트리거가 채팅 메시지와 activity_status를 처리한다. 앱은 진행률, 하루 영상, 내 기록 쿼리를 무효화한다.

## 엣지 케이스
- 03:59 KST에 찍은 기록은 전날 day_key, 04:01에 찍은 기록은 당일 day_key로 들어간다.
- 오프라인 상태에서 찍고 나중에 올림 → `captured_at`은 촬영 시각이므로 day_key도 촬영 시각 기준이다. 24시간 안에 도착하면 인정하고, 넘으면 영구 실패로 안내한다(REC-R13).
- 3:50에 찍고 4:10에 올라감 → 촬영 시각 기준이라 전날 기록으로 들어간다.
- 기기 시각이 미래로 조작됨 → 5분 넘게 앞서면 거부한다. 과거로 조작해서 지난 날을 채우는 것은 24시간 범위로 제한된다.
- 기록을 지움 → 활동 소식 메시지도 사라진다. 이미 보낸 푸시는 되돌릴 수 없다.
- 보관 기간이 지난 클립 → 하루 영상에서 "보관 기간이 지난 영상"으로 표시하고 건너뛴다. 입력값과 진행률은 남는다(REC-R16).
- 큐 재시도 중 앱이 종료됨 → 다음 실행 때 영속화된 큐를 이어서 처리한다.
- 업로드는 됐는데 INSERT 전에 실패함 → 같은 id로 다시 시도하므로 Storage 파일을 덮어쓰고 기록은 하나만 남는다.
- 기록 제한에 걸림 → 촬영 전에 미리 확인해서 카메라 화면에서 안내한다. 최종 판단은 DB 트리거가 한다.
- 촬영 중 전화가 오거나 앱이 백그라운드로 감 → 녹화를 버린다.

## 테스트
| 대상 | 방법 | 수락 기준 |
|---|---|---|
| `buildZodSchema`(형식별, 필수/선택, 단위) | Jest | REC-R5 |
| day_key 계산(`src/lib/day-key`) 03:59 / 04:00 / 04:01, 자정 | Jest | REC-R8 |
| 업로드 큐 재시도, 영속화, 서버 오류 시 중단 | Jest(Supabase 클라이언트 모킹) | REC-R6 |
| 트리거: values 검증, 기록 제한, 30개 상한, 비참여자·기간 밖 거부, day_key | pgTAP (`test:db`) | REC-R7, R8 |
| 같은 id 두 번 INSERT 시 1건 | pgTAP | REC-R6 |
| system 메시지와 activity_status 생성 | pgTAP | REC-R9, R10 |
| 비멤버 select·Storage 접근 거부 | pgTAP | REC-R11 |
| 촬영 길이 제한, 품질, 권한 안내, 비행기 모드 업로드 | 기기 E2E(iOS, Android) | REC-R1~R4, R6 |
| `delete_record`(본인만, 메시지·파일 삭제 대기열), update 거부 | pgTAP | REC-R12 |
| 24시간 초과·5분 미래 거부, captured_at 기준 제한 검사 | pgTAP | REC-R13 |
| 재시도 분류, full jitter 상한 15분, `Retry-After`, 오프라인 시 횟수 미증가, 10회 후 stalled | Jest(시간·NetInfo 모킹) | REC-R14 |
| 전후면 전환과 방향 기억, 플래시 | 기기 E2E | REC-R15 |
| `expire_record_media`: 1년 지난 기록만 대상, 입력값 유지 | pgTAP | REC-R16 |
