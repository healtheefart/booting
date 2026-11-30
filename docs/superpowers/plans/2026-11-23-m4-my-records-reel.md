# M4 내 기록과 영상 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**단계:** M4
**상태:** 진행 중
**앞 계획 반영:** #1(2026-11-25), #2(2026-11-25), #25(2026-11-25), #37(2026-11-26), #40(2026-11-26), #49(2026-11-26), #62(2026-11-26), #67(2026-11-26), #68(2026-11-26), #69(2026-11-26), #71(2026-11-26), #72(2026-11-26), #76(2026-11-26), #82(2026-11-26), #84(2026-11-26), #90(2026-11-27), #92(2026-11-27), #105(2026-11-27), #109(2026-11-27), #113(2026-11-27), #131(2026-11-27), #132(2026-11-27), #135(2026-11-27), #136(2026-11-27), #140(2026-11-27), #141(2026-11-27)
**Depends on:** M1-T1~T13

**Goal:** 내 기록 탭(목록·캘린더·날짜 상세)에서 날짜별로 내 모든 챌린지 클립을 기기 안에서 mp4 하나로 합쳐 저장·공유하고, 하루 영상도 저장·공유하며, 기록·하루 영상·메시지에 리액션과 댓글을 단다.

**Architecture:** 서버는 본인 기록만 돌려주는 RPC 3개와 리액션·댓글 테이블·RPC를 마이그레이션으로 더하고 PGlite `test:db`로 검증한다. 합치기는 네이티브 모듈 `modules/clip-merger`(iOS AVFoundation, Android Media3 Transformer)가 하고, 작업 상태·진행률·임시 파일 정리·내려받기는 주입 가능한 순수 JS(`src/features/reel/merge/`)가 맡아 Jest로 검증한다. 화면은 얇게 두고 캘린더 칸·대기열 합치기 같은 표시 로직은 `src/features/my-records/`의 순수 함수로 둔다.

**Tech Stack:** M1과 같음(Expo SDK 58, TanStack Query, Zustand, zod, Jest, PGlite) + `expo-file-system`, `expo-media-library`, `expo-sharing`, Expo Modules API(Swift, Kotlin), AndroidX Media3 Transformer.

**Spec:** `docs/superpowers/specs/2026-11-23-booting-design.md`(6.1, 8장), `docs/specs/10-my-records/`(MY-R1~R8), `docs/specs/06-reel/`(REEL-R5~R8, R12, R13), `docs/specs/08-social/`(SOC-R1, R2, R4), `docs/design-docs/decisions/ADR-0003-on-device-clip-merge.md`

## Global Constraints
- M1 계획의 Global Constraints(day_key 4시 경계, RLS 필수, `security definer` + `set search_path = ''` + `auth.uid()` 확인, `app_now()`, P0001 오류 코드, 테스트 이름에 기준 ID, 의존 방향)를 모두 따른다.
- 영상은 서버로 보내지 않는다. 합치기는 기기 안에서만 한다. 출력 720×1280 mp4, 원본 오디오 포함, 개수·전체 길이 제한 없음.
- 서명 URL은 3600초. 403이면 그 클립만 한 번 다시 발급한다.
- 진행률: 내려받기 0~40%, 합치기 40~95%, 저장·공유 95~100%. 내려받기 동시 4개.
- 합치기는 앱 전체에서 동시에 하나만. 저장·공유가 끝나거나 취소·실패하면 내려받은 클립과 만든 mp4 임시 파일을 지운다. 앱 시작 때 남은 임시 폴더를 지운다.
- 파일 이름: 하루 영상 `booting_<챌린지 제목>_<YYYY-MM-DD>.mp4`(제목은 `custom_title ?? title`), 날짜 전체 `booting_<YYYY-MM-DD>.mp4`. 파일 이름에 쓸 수 없는 문자는 `_`.
- 공유는 시스템 공유 시트(`expo-sharing`)만. 카카오 SDK를 쓰지 않는다.
- 리액션 6종 `thumbs_up 👍, heart ❤️, clap 👏, fire 🔥, laugh 😂, muscle 💪`. 대상·사용자·종류별 하나, 다시 누르면 취소. 댓글 1~300자, 수정 불가, 본인만 삭제.
- 내 기록 RPC는 다른 user_id를 받는 인자를 두지 않는다. 내 기록 탭은 항상 이번 달 캘린더로 연다(보기 선택을 저장하지 않는다).
- 깊이: 내 기록 탭(1) → 날짜 상세(2) → 하루 영상(3). 합치기 진행은 전역 바, 저장·공유 선택은 시트(깊이에 세지 않음).

## Review Focus
1. **취소 뒤 늦게 오는 이벤트:** 취소한 뒤 네이티브 진행률·완료 이벤트나 끝난 내려받기가 도착해도 상태가 `canceled`로 남고 임시 폴더가 다시 생기지 않아야 한다 → Task 4 `REEL-R12: canceled 뒤 progress·merged 이벤트는 무시`, Task 5 `MY-R6: 취소 후 늦게 끝난 내려받기는 상태를 바꾸지 않음`.
2. **앱 강제 종료 뒤 남은 임시 파일:** 합치는 중 앱을 죽였다 다시 열면 `merge/` 폴더가 지워져야 한다 → Task 4 `REEL-R12: 앱 시작 정리는 merge 폴더 전체를 지움`.
3. **4시 경계:** 03:59 KST에 찍은 기록은 전날 캘린더 칸과 전날 합치기에 들어가야 한다 → Task 2 `MY-R3: 03:59 기록은 전날 칸`, `MY-R5: my_day_clips 03:59는 전날`.
4. **나간 그룹의 내 기록:** 그룹을 나간 뒤에도 목록·캘린더·합치기에 내 기록이 나오고 내 영상 서명이 되어야 한다(다른 사람 영상은 안 됨) → Task 2 `MY-R1: 나간 그룹 기록도 포함`, `MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가`.
5. **하루 영상 대상 키:** 같은 사람이 같은 하루 영상에 같은 종류를 두 번 눌러도 하나이고, 다른 날짜·다른 챌린지는 별개여야 한다 → Task 3 `SOC-R1: day_reel 대상은 (user, challenge, day_key)로 구분`.

## 사람이 먼저 준비할 것
- [ ] Mac(Xcode)과 iOS 실기기, Android 실기기(또는 Android Studio) → Task 1, Task 8
- [ ] M1의 호스팅 Supabase 프로젝트(마이그레이션 적용, 타입 생성) → Task 9, Task 10
- [ ] 앞 단계 완료: M1 전체, M2의 채팅 화면·푸시 탭 처리 → Task 9, Task 10

**지금 바로 할 수 있는 것:** Task 2~7(DB 마이그레이션과 test:db, 합치기 상태·실행 로직, 내 기록·소셜 순수 로직). Task 1·8(네이티브)과 Task 9~11(화면·기기 E2E)은 위 준비물이 있어야 한다.

## 앞 단계에서 받는 것
| 출처 | 받는 것 |
|---|---|
| M1 | DB: `app_now()`, `day_key_of(ts)`, `current_day_key()`, `is_group_member(gid)`, 테이블 `records`(`video_path` null = 만료, `media_expired_at`), `challenges`(`icon`), `challenge_fields`, `challenge_participants`(`custom_title`), `groups`, `group_members`(`left_at`), `messages`, RPC `day_reel`, `my_challenge_cards`, Storage 버킷 `records`(`{group_id}/{challenge_id}/{record_id}.mp4\|.jpg`, insert 시 `owner = auth.uid()`) |
| M1 | 테스트: `createTestDb()`가 돌려주는 `db.as`, `db.admin`, `db.createUser`, `db.setNow`, `db.insertRecord`, `db.seedGroup`, 그리고 `expectPgError`, `pgErrorCode`(`supabase/tests/helpers/db.ts`), 준비 함수 `makeChallenge`, `addMember`, `kst`, `recordAt`(`supabase/tests/helpers/fixtures.ts`). PGlite `storage.objects`에 `owner` 열 있음(`stubs.sql`) |
| M1 | 앱: `src/lib/day-key`(`dayKeyOf`, `currentDayKey`, `addDays`), `src/lib/upload-queue`(`UploadJob`, `jobs()`, `subscribe()`), `src/features/challenges`의 `displayTitle`, `ChallengeField`, `src/features/reel`의 `formatOverlay`, `createPlayerQueue`, `hasReelEntry`, 화면 `app/(tabs)/_layout.tsx`(내 기록 탭 자리), `app/challenge/[id]/reel/[userId]/[day].tsx` |
| M2(PR #1에서 확정) | REC-R17 만료 예고 푸시 payload `data: { kind: 'media_expiring', dayKey: 'YYYY-MM-DD' }`(`supabase/migrations/20261123000105_media_expiring.sql`의 `notify_media_expiring`) |
| M2(설계 문서 기준 가정) | 채팅 화면의 메시지 행 컴포넌트(리액션·댓글을 붙일 자리), 푸시 탭 처리기(`kind`별 라우팅), `send-push`(M4에서는 쓰지 않음 — 물을 것 1) |
| M3(설계 문서 기준 가정) | 받는 것 없음 |

## 파일 구조
```
supabase/migrations/20261123000301_my_records.sql          RPC 3개
supabase/migrations/20261123000303_records_owner_select.sql  Storage 본인 select 정책(#16, PR #37 머지 뒤라 파일을 나눔)
supabase/migrations/20261123000302_reactions_comments.sql  reactions, comments, RPC
supabase/tests/{my-records,reactions-comments}.test.ts
modules/clip-merger/                           Expo 네이티브 모듈(index.ts, ios/, android/)
src/features/reel/merge/                       file-name, temp, job-reducer, store, runner, native-deps, MergeProgressBar
src/features/my-records/                       calendar, pending, day-detail, entry, queryKeys, queries, 화면 컴포넌트
src/features/social/                           reactions, comments, target, queryKeys, errors, queries, ReactionBar, CommentSheet
app/(tabs)/my-records.tsx, app/my-records/[day].tsx
```

---

### Task 1: clip-merger 스파이크(클립 2개 합치기)

가장 위험한 네이티브 합치기를 먼저 확인한다. 결과로 Task 8의 방식을 확정한다.

**Files:**
- Create: `modules/clip-merger/{expo-module.config.json,index.ts,ios/ClipMergerModule.swift,android/src/main/java/.../ClipMergerModule.kt}`(`npx create-expo-module@latest --local clip-merger`)

**Interfaces:**
- Produces(스파이크용, Task 8에서 확장): `merge(uris: string[], opts: { width: 720; height: 1280; outputDir: string; outputName: string }): Promise<{ uri: string }>`

- [x] **Step 1:** 모듈 생성. iOS: `AVMutableComposition`에 비디오·오디오 트랙을 차례로 붙이고 `AVMutableVideoComposition`(renderSize 720×1280, 각 클립 `preferredTransform` 반영) + `AVAssetExportSession`(`AVFileType.mp4`). Android: `EditedMediaItemSequence` → `Composition` → `Transformer`(출력 `MimeTypes.VIDEO_H264`, `Presentation.createForWidthAndHeight(720, 1280, LAYOUT_SCALE_TO_FIT)`).
- [ ] **Step 2:** 개발 빌드 화면 하나(임시, 커밋하지 않음)에서 앱 카메라로 찍은 전면 1개 + 후면 1개를 합친다. [HUMAN-GATE: mac, device]
- [ ] **Step 3: 확인(iOS·Android 각각):** 결과 mp4가 기본 갤러리에서 소리와 함께 끝까지 재생, 해상도 720×1280, 방향 올바름, 2개 합치는 시간. [HUMAN-GATE: mac, device]
- [ ] **Step 4:** 결과(시간, 오디오 없는 클립 처리 방법, Media3 버전, 문제)를 이 계획 "알게 된 것"에 적는다. 한쪽 OS에서 위 확인이 안 되면 멈추고 "막힌 것"에 적어 사용자에게 묻는다. (Step 2·3 기기 결과로만 쓸 수 있다.) [HUMAN-GATE: mac, device]
- [x] **Step 5: 커밋** `chore(reel): clip-merger 모듈 스파이크(클립 2개 합치기) (REEL-R5)`

### Task 2: 내 기록 RPC와 Storage 본인 읽기(DB)

**Files:**
- Create: `supabase/migrations/20261123000301_my_records.sql`, `supabase/tests/my-records.test.ts`(시드는 M1 `db.seedGroup`·`makeChallenge`·`recordAt`을 쓴다)
- Create: `supabase/migrations/20261123000303_records_owner_select.sql`(Storage 본인 select 정책), `docs/design-docs/decisions/ADR-0021-own-clips-storage-select.md`
- Modify: `docs/SECURITY.md`(영상 줄), `docs/design-docs/decisions/README.md`, `docs/specs/10-my-records/design.md`(RPC 시그니처, Storage 정책, 화면 표에 "깊이" 열: 탭 1, 날짜 상세 2, 하루 영상 3, 진행 바·저장/공유 시트는 깊이 없음)

**Interfaces:**
- Consumes: M1 `records`, `challenges`, `challenge_participants`, `groups`, `challenge_fields`, `day_key_of`
- Produces(모두 `security definer`, `set search_path = ''`, 첫 줄 `auth.uid()` null이면 `not_authenticated`, `where r.user_id = auth.uid()`, 현재 멤버십과 무관):
  - `my_records_page(p_cursor_captured_at timestamptz, p_cursor_id uuid, p_limit int) returns table(record_id uuid, challenge_id uuid, group_id uuid, group_name text, title text, custom_title text, icon text, captured_at timestamptz, day_key date, values jsonb, fields jsonb, thumb_path text)` — `(captured_at, id) desc`, 커서보다 앞선 행, `p_limit`은 1~50으로 자름. `fields`는 `[{key,label,kind,unit,sort_order}]`
  - `my_records_by_month(p_month date) returns table(day_key date, challenge_id uuid, icon text, record_count int)` — `p_month`가 속한 달의 day_key, `day_key asc`, 같은 날은 그날 첫 `captured_at asc`
  - `my_day_clips(p_day date) returns table(record_id uuid, challenge_id uuid, group_id uuid, group_name text, title text, custom_title text, icon text, captured_at timestamptz, values jsonb, fields jsonb, video_path text, thumb_path text, duration_ms int, video_expired boolean)` — `captured_at asc`
  - Storage 정책 추가: `records` 버킷 select에 `owner = auth.uid()`를 OR로 더한다(나간 그룹의 내 클립 서명용; `sign-my-clips` Edge Function 대신 — 결정 #16, ADR-0021). 별도 permissive 정책 `records_objects_select_own`으로 두어 M1 `records_objects_select`는 그대로 둔다.
  - ★(보안 검토) 세 RPC 모두 `revoke execute … from public, anon` + `grant execute … to authenticated`.
  - ★(보안 검토) `challenge_participants`는 `cp.user_id = auth.uid()` 조건의 left join으로 붙인다(참여 취소했으면 `custom_title` null, 행이 늘지 않음).

- [x] **Step 1: 실패하는 테스트** `my-records.test.ts`(사용자 A·B, 그룹 G1·G2, A는 G1·G2 챌린지 참여):
  - `MY-R1: 세 RPC 모두 A의 기록만, 같은 그룹 B의 기록은 없음`
  - `MY-R1: 나간 그룹 기록도 포함`(A가 `leave_group(G2)` 뒤에도 G2 기록 나옴)
  - `MY-R1: 다른 user_id를 받는 인자가 없음`(`pg_proc`에서 세 함수의 인자 이름 확인)
  - ★ `MY-R1: anon은 세 RPC를 부를 수 없음`(권한 거부 SQLSTATE 42501을 단언)
  - `MY-R2: 25건을 limit 10으로 세 번 넘기면 25건 중복·누락 없이 최신순`, `MY-R2: 같은 captured_at 두 건도 커서로 빠지지 않음`, `MY-R2: custom_title·icon·group_name·fields 포함`, ★ `MY-R2: 같은 챌린지 B의 custom_title은 A 결과에 나오지 않고 행이 늘지 않음`
  - `MY-R3: 한 날 챌린지 2개(기록 3건, 1건)면 행 2개, record_count 3과 1`, `MY-R3: 03:59 기록은 전날 칸, 04:01은 당일`, `MY-R3: 달 경계(12/1 03:59 KST 기록은 11월 조회에 나옴)`, `MY-R3: 아이콘 null이면 icon null`
  - `MY-R4/R5: my_day_clips는 여러 챌린지를 captured_at 오름차순으로`, `MY-R5: my_day_clips 03:59는 전날`, `MY-R5: video_path null이면 video_expired true`
  - `MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가`(A가 G2를 나간 뒤 A 소유 객체 select 1행, B 소유 객체 0행)
- [x] **Step 2:** `npm run test:db -- my-records` → FAIL(함수 없음).
- [x] **Step 3:** 마이그레이션 작성. `fields`는 `challenge_fields`를 `jsonb_agg(... order by sort_order)`로 붙인다. `challenge_participants`는 `cp.user_id = auth.uid()` left join.
- [x] **Step 4:** `npm run test:db` 전체 통과(M1 테스트 회귀 없음).
- [x] **Step 5:** `design.md` 수정(위 Files 참고).
- [x] **Step 6: 커밋** `feat(my-records): 본인 기록 목록·월별·날짜 RPC와 Storage 본인 읽기 (MY-R1~R5)`

### Task 3: 리액션·댓글(DB)

**Files:**
- Create: `supabase/migrations/20261123000302_reactions_comments.sql`, `supabase/tests/reactions-comments.test.ts`
- Modify: `docs/specs/08-social/design.md`(대상 키 정규화 확정 반영)

**Interfaces:**
- Produces(DB):
  - 대상 컬럼(두 테이블 공통): `target_type text check in ('record','day_reel','message')`, `record_id uuid null references records on delete cascade`, `message_id uuid null references messages on delete cascade`, `reel_user_id uuid null references profiles on delete cascade`, `reel_challenge_id uuid null references challenges on delete cascade`, `reel_day_key date null`, `group_id uuid not null references groups on delete cascade`(RPC가 대상에서 계산). check: `target_type`에 맞는 컬럼만 채워짐.
  - `reactions(id uuid pk, …대상, user_id uuid not null references profiles on delete cascade, kind text check in ('thumbs_up','heart','clap','fire','laugh','muscle'), created_at)`, `unique nulls not distinct (user_id, kind, target_type, record_id, message_id, reel_user_id, reel_challenge_id, reel_day_key)`
  - `comments(id uuid pk, …대상, user_id uuid null references profiles on delete set null, author_deleted boolean not null default false, body text check (char_length(body) between 1 and 300), created_at, deleted_at timestamptz null)`
  - RLS: 두 테이블 select `is_group_member(group_id)`(comments는 `and deleted_at is null`), insert·update·delete 정책 없음(RPC로만)
  - RPC(security definer): `toggle_reaction(p_target_type text, p_target_id uuid, p_reel_user_id uuid, p_reel_challenge_id uuid, p_reel_day_key date, p_kind text) returns boolean`(true = 켜짐, false = 꺼짐), `add_comment(p_id uuid, p_target_type text, p_target_id uuid, p_reel_user_id uuid, p_reel_challenge_id uuid, p_reel_day_key date, p_body text) returns uuid`(같은 `p_id` 재요청은 기존 id 반환, body는 trim 후 저장), `delete_comment(p_id uuid) returns void`(`deleted_at = app_now()`)
  - 대상 확인: record → 그 기록의 그룹, message → 메시지의 그룹, day_reel → 챌린지의 그룹이고 그 (user, challenge, day_key)에 기록이 1건 이상. 요청자는 그 그룹 현재 멤버.
  - 오류 코드: `invalid_target`, `not_member`, `invalid_reaction`, `invalid_comment`, `not_author`
  - ★(보안 검토) 세 RPC 모두 `revoke execute … from public, anon` + `grant execute … to authenticated`.
  - ★(보안 검토) `add_comment`: 같은 `p_id` 행이 있으면 작성자·대상이 같을 때만 기존 id를 돌려주고, 다르면 거부한다(`invalid_comment`). 기존 행은 절대 갱신하지 않는다.
  - ★(보안 검토) `delete_comment`: 작성자 비교는 `is distinct from`(null 안전). `user_id`가 null인 댓글도 `not_author`.
  - M5가 덧붙일 것: 차단 제외(SOC-R6, R12), `hidden_contents`(SOC-R14), 탈퇴 시 `author_deleted`(SOC-R13)

- [x] **Step 1: 실패하는 테스트** `reactions-comments.test.ts`:
  - `SOC-R1: 같은 대상·종류 두 번 누르면 true 뒤 false, 행 0`, `SOC-R1: 한 사람이 한 대상에 heart·fire 두 종류`, `SOC-R1: 'smile' 은 invalid_reaction`
  - `SOC-R1: day_reel 대상은 (user, challenge, day_key)로 구분`(같은 사람·같은 종류로 다른 day_key, 다른 챌린지에 누르면 행 3), `SOC-R1: 기록 없는 날의 day_reel 대상은 invalid_target`
  - `SOC-R1: target_type과 맞지 않는 컬럼 조합은 invalid_target`(record인데 `p_target_id` null)
  - `SOC-R2: 댓글 저장 후 같은 그룹 멤버가 select`, `SOC-R2: 공백만·301자는 invalid_comment, 300자 허용`, `SOC-R2: 같은 p_id 두 번이면 1행`, `SOC-R2: update 0행(정책 없음)`, `SOC-R2: 남의 댓글 delete_comment는 not_author`, `SOC-R2: 내 댓글 삭제 후 select에서 빠짐`, ★ `SOC-R2: 남의 댓글 id로 add_comment하면 그 댓글은 바뀌지 않음`, ★ `SOC-R2: 작성자가 없는(user_id null) 댓글 delete_comment는 not_author`
  - `SOC-R4: 다른 그룹 사용자는 reactions·comments select 0행`, `SOC-R4: 다른 그룹 대상에 toggle_reaction·add_comment는 not_member`, `SOC-R4: 나간 멤버는 새로 남길 수 없고 남긴 것은 남음`, `SOC-R4: 직접 insert는 RLS로 거부`, ★ `SOC-R4: anon은 toggle_reaction·add_comment·delete_comment를 부를 수 없음`
  - `REC-R12 대비: 기록을 지우면(admin delete) 그 기록의 리액션·댓글도 지워짐`
- [x] **Step 2:** `npm run test:db -- reactions-comments` → FAIL.
- [x] **Step 3:** 마이그레이션 작성(테이블 만드는 파일 안에서 RLS on).
- [x] **Step 4:** `npm run test:db` 전체 통과.
- [x] **Step 5:** 08-social `design.md`의 "대상 키는 M1 스키마 설계 때 확정" 문구를 위 컬럼 구조로 바꾼다.
- [x] **Step 6: 커밋** `feat(social): 리액션·댓글 테이블과 RPC (SOC-R1, R2, R4)`

### Task 4: 합치기 파일 이름·임시 폴더·작업 상태(순수 로직)

**Files:**
- Create: `src/features/reel/merge/{types.ts,file-name.ts,temp.ts,job-reducer.ts,store.ts}`와 `file-name.test.ts`, `temp.test.ts`, `job-reducer.test.ts`
- Modify: `src/features/reel/index.ts`(아래 공개), `docs/specs/06-reel/design.md`(상태에 `ready`, 요청 `intent` 추가)

**Interfaces:**
- Produces:
  - `type MergeIntent = 'save' | 'share' | 'ask'`
  - `type MergeRequest = { kind: 'reel'; challengeId: string; userId: string; dayKey: string; title: string; intent: MergeIntent } | { kind: 'day'; dayKey: string; intent: MergeIntent }`
  - `type MergeStatus = 'downloading' | 'merging' | 'ready' | 'saving' | 'done' | 'failed' | 'canceled'`
  - `type MergeErrorCode = 'no_clips' | 'download_failed' | 'merge_failed' | 'no_space' | 'permission_denied' | 'unknown'`
  - `type MergeJob = { id: string; request: MergeRequest; status: MergeStatus; progress: number; skipped: number; fileName: string; tempDir: string; outputUri: string | null; error: MergeErrorCode | null }`
  - `type MergeEvent = { type: 'download-progress'; done: number; total: number } | { type: 'merge-progress'; ratio: number } | { type: 'merged'; uri: string } | { type: 'saving' } | { type: 'finished' } | { type: 'failed'; error: MergeErrorCode } | { type: 'canceled' }`
  - `mergeFileName(req: MergeRequest): string`
  - `mergeRootDir(cacheDir: string): string` = `${cacheDir}merge/`, `mergeTempDir(cacheDir: string, jobId: string): string` = `${cacheDir}merge/${jobId}/`
  - `cleanupStaleMergeDirs(fs: { cacheDir: string; deleteDir(p: string): Promise<void> }): Promise<void>`
  - `createJob(id: string, req: MergeRequest, cacheDir: string): MergeJob`(status `downloading`, progress 0)
  - `mergeJobReducer(job: MergeJob, ev: MergeEvent): MergeJob`
  - `isActive(job: MergeJob | null): boolean`(downloading·merging·ready·saving)
  - `useMergeJobStore`(zustand, 영속화 없음): `{ job: MergeJob | null; set(job: MergeJob | null): void; dispatch(ev: MergeEvent): void }`
  - `mergeErrorMessage(code: MergeErrorCode): string`: `no_clips` "합칠 수 있는 영상이 없어요", `download_failed` "영상을 내려받지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요", `merge_failed` "영상을 합치지 못했어요. 다시 시도해 주세요", `no_space` "저장 공간이 부족해요. 공간을 비운 뒤 다시 시도해 주세요", `permission_denied` "사진 저장 권한이 꺼져 있어요. 설정에서 켜 주세요", `unknown` "잠시 후 다시 시도해 주세요"

- [x] **Step 1: 실패하는 테스트**
  - `REEL-R6: 하루 영상 이름 booting_<제목>_<YYYY-MM-DD>.mp4`(`'아침 운동'`, `'2026-11-23'` → `'booting_아침 운동_2026-11-23.mp4'`)
  - `REEL-R6: 파일 이름에 쓸 수 없는 문자와 제어 문자는 _`(대상 `/ \ : * ? " < > |`와 제어 문자, `'a/b:c'` → `'booting_a_b_c_2026-11-23.mp4'`)
  - `MY-R5: 날짜 전체는 booting_<YYYY-MM-DD>.mp4`
  - `REEL-R12: 앱 시작 정리는 merge 폴더 전체를 지움`(`cacheDir = 'file:///cache/'`이면 `deleteDir`가 `'file:///cache/merge/'`로 한 번 불림. 실제 `deleteDir`는 Task 8에서 `{ idempotent: true }`로 구현해 폴더가 없어도 오류가 나지 않게 한다)
  - `REEL-R12: 내려받기 진행률 2/4 → 0.2, 합치기 0.5 → 0.675, merged → 0.95와 ready, finished → 1과 done`
  - `REEL-R12: 진행률은 줄지 않음`(0.3 뒤 download 1/4 이벤트 → 0.3 유지)
  - `REEL-R12: canceled 뒤 progress·merged 이벤트는 무시`, `REEL-R8: failed 뒤 merged 무시, error 유지`
  - `REEL-R12: isActive는 ready까지 true, done·failed·canceled는 false`
  - `REEL-R8: 오류 코드마다 문구`
- [x] **Step 2:** `npm test -- src/features/reel/merge` → FAIL.
- [x] **Step 3:** 구현. 진행률 = 내려받기 `0.4 * done/total`, 합치기 `0.4 + 0.55 * ratio`, `merged` 0.95, `finished` 1. 종료 상태(done·failed·canceled)에서는 모든 이벤트를 무시한다.
- [x] **Step 4:** 테스트 통과. `design.md` 수정.
- [x] **Step 5: 커밋** `feat(reel): 합치기 파일 이름·임시 폴더·작업 상태 (REEL-R6, R8, R12, MY-R5)`

### Task 5: 합치기 실행기(순수 로직, 의존성 주입)

**Files:**
- Create: `src/features/reel/merge/{runner.ts,classify-error.ts}`, `runner.test.ts`, `classify-error.test.ts`
- Modify: `src/features/reel/index.ts`

**Interfaces:**
- Consumes: Task 4 타입·`createJob`·`mergeJobReducer`·`useMergeJobStore`·`mergeTempDir`·`mergeFileName`
- Produces:
  - `type MergeClip = { recordId: string; videoPath: string | null; capturedAt: string }`
  - `type MergeDeps = { listClips(req: MergeRequest): Promise<MergeClip[]>; signUrls(paths: string[]): Promise<Record<string, string>>; download(url: string, destUri: string, signal: AbortSignal): Promise<void>; merger: { merge(uris: string[], opts: { width: 720; height: 1280; outputDir: string; outputName: string }, onProgress: (ratio: number) => void): Promise<{ uri: string }>; cancel(): void }; media: { requestSavePermission(): Promise<boolean>; save(uri: string): Promise<void> }; share(uri: string): Promise<void>; fs: { cacheDir: string; makeDir(p: string): Promise<void>; deleteDir(p: string): Promise<void> }; newId(): string }`
  - `createMergeRunner(deps: MergeDeps, store?: typeof useMergeJobStore)` → `{ start(req: MergeRequest): Promise<{ ok: true } | { ok: false; reason: 'busy'; job: MergeJob }>; cancel(): Promise<void>; choose(action: 'save' | 'share'): Promise<'ok' | 'permission_denied'>; dismiss(): Promise<void>; retry(): Promise<{ ok: true } | { ok: false; reason: 'busy'; job: MergeJob }> }`
  - `classifyMergeError(err: unknown): MergeErrorCode`(네이티브 코드 `E_NO_SPACE` → `no_space`, `E_MERGE_FAILED` → `merge_failed`, 내려받기 오류 → `download_failed`, 그 밖 `unknown`)
  - `isHttp403(err: unknown): boolean`

- [x] **Step 1: 실패하는 테스트** `runner.test.ts`(가짜 deps, 가짜 타이머 없이 Promise 제어):
  - `REEL-R5: captured_at 오름차순으로 merge에 넘김`(listClips가 뒤섞인 순서여도)
  - `MY-R5: video_path null 클립은 빼고 skipped에 개수`, `MY-R5: 모두 만료면 no_clips로 failed, 다운로드 없음`
  - `REEL-R5: 클립 1개도 merge 호출`
  - `MY-R5: 내려받기 동시 4개를 넘지 않음`(10개 중 동시 진행 최대값 4)
  - `REEL-R13: 서명 URL 403이면 그 경로만 다시 서명해 한 번 더, 또 403이면 download_failed`
  - `REEL-R6: intent save면 내려받기 전에 권한 확인, 거부면 permission_denied로 failed하고 다운로드 없음`
  - `REEL-R6: intent save 성공이면 save(outputUri) 뒤 done`, `REEL-R7: intent share면 share(outputUri) 뒤 done`
  - `MY-R5: intent ask면 ready에서 멈추고 choose('share') 뒤 done`, `REEL-R6: ready에서 choose('save') 권한 거부면 'permission_denied' 반환하고 ready 유지`
  - `REEL-R13: done·failed·canceled·dismiss 모두 tempDir 삭제`(각각 `deleteDir(tempDir)` 1회)
  - `REEL-R12: 진행 중 start는 busy와 현재 job`, `REEL-R12: 구독자가 없어도 작업이 끝까지 진행`
  - `MY-R6: cancel은 다운로드 abort와 merger.cancel 호출 뒤 canceled`, `MY-R6: 취소 후 늦게 끝난 내려받기는 상태를 바꾸지 않음`
  - `REEL-R8: merge 거부(E_NO_SPACE)면 no_space로 failed, retry는 같은 request로 새 job`
- [x] **Step 2:** `npm test -- src/features/reel/merge/runner` → FAIL.
- [x] **Step 3:** 구현. 출력 `outputDir = tempDir`, `outputName = job.fileName`. 내려받기 파일은 `${tempDir}clip_<순번>.mp4`. 작업마다 `AbortController` 하나.
- [x] **Step 4:** 테스트 통과.
- [x] **Step 5: 커밋** `feat(reel): 합치기 실행기(내려받기·합치기·저장·공유·정리) (REEL-R5~R8, R12, R13, MY-R5, R6)`

### Task 6: 내 기록 순수 로직(캘린더·대기열·날짜 상세·진입)

**Files:**
- Create: `src/features/my-records/{types.ts,calendar.ts,pending.ts,day-detail.ts,entry.ts,queryKeys.ts,strings.ts,index.ts}`와 각 `*.test.ts`

**Interfaces:**
- Consumes: Task 2 RPC 행 타입(`MyRecordRow`, `MyMonthRow`, `MyDayClipRow`), M1 `UploadJob`, `dayKeyOf`, `currentDayKey`, `displayTitle`, `formatOverlay`, `hasReelEntry`
- Produces:
  - `buildMonthGrid(month: string /* 'YYYY-MM' */): ({ dayKey: string } | null)[][]`(일요일 시작, 주마다 7칸)
  - `monthOf(dayKey: string): string`, `addMonths(month: string, n: number): string`
  - `type CellMark = { kind: 'icon'; icon: string } | { kind: 'dot' }`
  - `cellMarks(items: { challengeId: string; icon: string | null }[], max = 3): { marks: CellMark[]; more: number; }`
  - `type ChallengeInfo = Record<string, { title: string; custom_title: string | null; icon: string | null; group_name: string }>`(`my_challenge_cards`에서 만듦)
  - `pendingJobs(jobs: UploadJob[]): UploadJob[]`(state `pending`·`uploading`·`stalled`만, `rejected` 제외)
  - `mergePendingIntoList(rows: MyRecordRow[], jobs: UploadJob[], info: ChallengeInfo): ListItem[]`, `ListItem = { kind: 'server'; row: MyRecordRow } | { kind: 'pending'; job: UploadJob; title: string; groupName: string }` — pending을 `capturedAt desc`로 맨 위, 서버에 같은 id가 있으면 pending 제외
  - `mergePendingIntoMonth(rows: MyMonthRow[], jobs: UploadJob[], info: ChallengeInfo, month: string): Record<string, { items: { challengeId: string; icon: string | null; pending: boolean }[] }>` — job의 day는 `dayKeyOf(capturedAt)`, 그 달만
  - `groupDayClips(rows: MyDayClipRow[]): { challengeId: string; title: string; icon: string | null; groupName: string; records: MyDayClipRow[]; showReel: boolean }[]`(챌린지별, 첫 `captured_at` 순, `title = custom_title ?? title`, `showReel = hasReelEntry(records.length)`), `canMergeDay(rows): boolean`(`video_expired` 아닌 행이 하나라도)
  - `initialView(now: Date, pushDayKey?: string | null): { view: 'calendar'; month: string; selectedDay: string | null }`
  - `parseExpiringPush(data: unknown): string | null`(zod, `{ kind: 'media_expiring', dayKey: /^\d{4}-\d{2}-\d{2}$/ }`)
  - `onDayPress(dayKey: string, hasRecords: boolean): { navigate: false } | { navigate: true; href: string }`(`/my-records/${dayKey}`)
  - `myRecordsKeys = { all: ['my-records'], page: ['my-records','page'], month: (m: string) => ['my-records','month',m], day: (d: string) => ['my-records','day',d] }`(무효화: 기록 INSERT 성공 시 `all`)
  - 문구: `'올리는 중'`, `'이날 영상 합치기'`, `'하루 영상 보기'`, `'보관 기간이 지난 영상 {n}개는 빼고 합쳤어요'`, `'이미 합치는 중이에요'`

- [x] **Step 1: 실패하는 테스트**
  - `MY-R3: 2026-11 그리드는 일요일 시작 5주, 11/1은 일요일 칸`(실제 요일에 맞춰 단언), `MY-R3: 2027-02 그리드 28일`
  - `MY-R3: 아이콘 있으면 icon, 없으면 dot`, `MY-R3: 챌린지 5개면 marks 3개, more 2`, `MY-R3: 3개 이하면 more 0`
  - `MY-R7: rejected는 올리는 중에 넣지 않음`, `MY-R7: 목록 맨 위에 pending, 서버에 같은 id가 있으면 제외`, `MY-R7: 캘린더 03:59 KST 대기열 기록은 전날 칸에 pending 표시`, `MY-R7: 같은 날 같은 챌린지가 서버에도 있으면 칸 하나에 pending true`, `MY-R7: 다른 달 job은 넣지 않음`
  - `MY-R4: 챌린지별 묶음, custom_title 우선`, `MY-R4: 기록 없는 날 onDayPress는 navigate false`, `MY-R5: 전부 만료면 canMergeDay false`
  - `MY-R8: 처음 열면 이번 달 캘린더, 선택 없음`, `MY-R8: 12/1 03:00 KST에는 11월`, `MY-R8: 푸시 dayKey 2026-03-14면 month 2026-03, selectedDay 2026-03-14`, `MY-R8: 잘못된 푸시 data는 null`
- [x] **Step 2:** `npm test -- src/features/my-records` → FAIL.
- [x] **Step 3:** 구현(`buildMonthGrid`는 `Date.UTC`로 요일 계산, 시간대 무관).
- [x] **Step 4:** 테스트 통과.
- [x] **Step 5: 커밋** `feat(my-records): 캘린더 칸·대기열 합치기·날짜 상세·진입 로직 (MY-R3~R5, R7, R8)`

### Task 7: 리액션·댓글 순수 로직

**Files:**
- Create: `src/features/social/{target.ts,reactions.ts,comments.ts,errors.ts,queryKeys.ts,index.ts}`와 각 `*.test.ts`

**Interfaces:**
- Consumes: Task 3 RPC·테이블 모양
- Produces:
  - `type SocialTarget = { type: 'record'; recordId: string } | { type: 'message'; messageId: string } | { type: 'day_reel'; userId: string; challengeId: string; dayKey: string }`
  - `targetKey(t: SocialTarget): string`, `toRpcArgs(t: SocialTarget): { p_target_type; p_target_id; p_reel_user_id; p_reel_challenge_id; p_reel_day_key }`, `targetFilter(t)`(select용 컬럼 조건 객체)
  - `REACTIONS: readonly { kind: ReactionKind; emoji: string; label: string }[]` = 👍 좋아요, ❤️ 하트, 👏 박수, 🔥 불꽃, 😂 웃음, 💪 힘내요(이 순서)
  - `summarizeReactions(rows: { kind: string; user_id: string }[], me: string): { kind: ReactionKind; emoji: string; label: string; count: number; mine: boolean }[]`(6종 고정 순서, 모르는 kind 무시)
  - `applyToggle(summary, kind): summary`(낙관적 업데이트)
  - `commentSchema`(trim 1~300, 문구 "댓글은 1~300자로 써 주세요"), `remainingChars(body: string): number`
  - `socialErrorMessage(code: string): string`(`invalid_target` "이 항목에는 남길 수 없어요", `not_member` "그룹 멤버만 남길 수 있어요", `invalid_reaction`, `invalid_comment`, `not_author` "내 댓글만 지울 수 있어요", 그 밖 "잠시 후 다시 시도해 주세요")
  - `socialKeys = { reactions: (t) => ['social','reactions',targetKey(t)], comments: (t) => ['social','comments',targetKey(t)] }`

- [x] **Step 1: 실패하는 테스트**: `SOC-R1: 6종 순서와 count·mine`, `SOC-R1: applyToggle 켜기·끄기(count ±1, mine 반전)`, `SOC-R1: 모르는 kind 무시`, `SOC-R1: day_reel targetKey는 user·challenge·day를 모두 담음`, `SOC-R2: 공백만 거부, 300자 허용, 301자 거부, remainingChars`, `SOC-R2/R4: 오류 코드별 문구`.
- [x] **Step 2:** FAIL 확인 → 구현 → `npm test -- src/features/social` 통과.
- [x] **Step 3: 커밋** `feat(social): 리액션 요약·낙관적 토글과 댓글 스키마 (SOC-R1, R2, R4)`

### Task 8: clip-merger 완성(진행률·취소·레터박스·오디오)

**Files:**
- Modify: `modules/clip-merger/index.ts`, `ios/ClipMergerModule.swift`, `android/.../ClipMergerModule.kt`
- Create: `src/features/reel/merge/native-deps.ts`(Task 5 `MergeDeps`를 실제 모듈로 채움: `expo-file-system` 내려받기, `supabase.storage.from('records').createSignedUrls(paths, 3600)`, `expo-media-library`(`requestPermissionsAsync(true)`, `saveToLibraryAsync`), `expo-sharing.shareAsync`)
- ★(보안 검토) Create: `src/features/reel/merge/native-deps.test.ts`(`expo-media-library`를 mock해 쓰기 전용 요청을 확인: `REEL-R6: 저장 권한은 쓰기 전용(writeOnly)으로 요청`)
- Modify: `app.json`(iOS `NSPhotoLibraryAddUsageDescription` "하루 영상을 사진 앱에 저장하려고 사진 추가 권한이 필요해요", Android 권한)

**Interfaces:**
- Produces(JS): `merge(uris, { width: 720, height: 1280, outputDir, outputName }): Promise<{ uri: string }>`, 이벤트 `onProgress({ progress: number })`(0~1), `cancel(): void`, 거부 코드 `E_MERGE_FAILED`, `E_NO_SPACE`, `E_CANCELED`

- [x] **Step 1:** Task 1 방식에 진행률(iOS `exportSession.progress` 타이머 대신 0.1초 간격 KVO/`states`, Android `Transformer.getProgress`), `cancel()`(iOS `cancelExport`, Android `cancel`), 해상도·방향이 다른 클립의 720×1280 레터박스, 오디오 없는 클립은 무음 구간(iOS 빈 시간 범위 삽입, Android 시퀀스 강제 오디오 트랙), 저장 공간 부족은 `E_NO_SPACE`를 넣는다. 메모리는 스트리밍 내보내기에 맡긴다(전체를 메모리에 올리지 않음).
- [ ] **Step 2: 기기 E2E(iOS·Android 각각):** REEL-R5 클립 30개(전면·후면 섞음, 오디오 없는 클립 1개)를 합친 mp4가 기본 갤러리에서 소리와 함께 끝까지 재생, 처리 시간 측정(목표 20초, 결과를 "알게 된 것"에), 합치는 중 `cancel()` 후 출력 파일 없음. [HUMAN-GATE: mac, device]
- [x] **Step 3: 커밋** `feat(reel): clip-merger 진행률·취소·레터박스·무음 채우기 (REEL-R5, R8, R12)`

### Task 9: 내 기록 화면과 전역 합치기 바

**Depends on:** M1, M2-T13, M2-T14

**Files:**
- Create: `app/my-records/[day].tsx`, `src/features/my-records/{queries.ts,MonthCalendar.tsx,RecordListItem.tsx,DayDetail.tsx}`, `src/features/reel/merge/{MergeProgressBar.tsx,use-merge-runner.ts}`
- Modify: `app/(tabs)/my-records.tsx`(M1이 만든 자리 화면을 바꿈), `app/_layout.tsx`(앱 시작 시 `cleanupStaleMergeDirs`, `MergeProgressBar` 마운트), M2 푸시 탭 처리기(`media_expiring` → `parseExpiringPush` → 내 기록 탭), INSERT 성공 시 `myRecordsKeys.all` 무효화(records 공개 API `useOnRecordsUploaded`로 구독), `src/lib/database.types.ts`(재생성)
- 대기열 작업은 records 공개 API `useUploadJobs(userId)`로 받아 넘긴다(현재 사용자 작업만, Task 12·#57).

- [x] **Step 1:** 호스팅 DB에 `20261123000301`·`302`·`303` 적용, 타입 재생성. [HUMAN-GATE: account]
- [x] **Step 2:** 탭: 상단 [캘린더] [목록] 전환(`useState`, 저장 안 함), 캘린더(달 넘기기, 앞뒤 달 미리 불러오기, 칸 아이콘 크기 고정, `+N`, 올리는 중 표시), 목록(`my_records_page` 무한 스크롤, FlatList 가상화, 썸네일 서명 URL, `formatOverlay` 요약, 올리는 중 행). 날짜 상세: 챌린지별 기록, [하루 영상 보기] → `app/challenge/[id]/reel/[me]/[day]`(나간 그룹이면 이 화면이 `day_reel` 대신 `my_day_clips` 결과에서 그 챌린지 행만 골라 내 영상만 재생하고, 리액션·댓글 칸은 보이지 않는다. `records_select`·`day_reel` 접근 규칙은 바꾸지 않는다. 결정 기록 2026-11-25 참고), [이날 영상 합치기] → `start({ kind: 'day', dayKey, intent: 'ask' })`, 진행 중이면 현재 작업 표시. 전역 바: 진행률 %, [취소], ready면 [저장] [공유] 시트, 끝나면 토스트, 빠진 개수 안내. 모든 버튼에 `accessibilityLabel`·44pt.
- [ ] **Step 3: 기기 E2E(iOS·Android):** MY-R1~R8(나간 그룹 기록 포함, 비행기 모드에서 찍은 기록이 올리는 중으로 보임, 합치는 중 다른 탭 이동 후 완료 토스트, 취소 후 임시 폴더 없음, 만료 예고 푸시로 해당 날짜 선택), REEL-R12(합치는 중 앱 종료 → 재실행 시 임시 폴더 없음). [HUMAN-GATE: device]
- [x] **Step 4: 커밋** `feat(my-records): 내 기록 탭·날짜 상세·전역 합치기 바 (MY-R1~R8)`

### Task 10: 하루 영상 저장·공유와 리액션·댓글 화면

**Depends on:** M1, M2-T13, M2-T14

**Files:**
- Create: `src/features/social/{queries.ts,ReactionBar.tsx,CommentSheet.tsx}`
- Modify: `app/challenge/[id]/reel/[userId]/[day].tsx`(아래 버튼), M2 채팅 메시지 행 컴포넌트(리액션 바·댓글 열기)

- [x] **Step 1:** 플레이어 아래 [다시 보기] [저장] [공유]: `start({ kind: 'reel', …, title: displayTitle(challenge, me), intent })`, 모든 클립 만료면 저장·공유 비활성. 권한 거부 시 `Linking.openSettings()` 안내.
- [x] **Step 2:** `ReactionBar`(6종, 낙관적 `applyToggle` → `toggle_reaction`, 실패 시 되돌리고 문구), `CommentSheet`(목록, 300자 카운터, 내 댓글만 삭제 메뉴, 클라이언트 id로 `add_comment`). 하루 영상 화면에는 `day_reel` 대상, 채팅 메시지에는 `message` 대상으로 붙인다. 기록(`record`) 대상 UI 위치는 "물을 것 2" 답을 받은 뒤 붙인다.
- [ ] **Step 3: 기기 E2E:** REEL-R5~R8(30개 저장·공유, 카톡 공유, 파일 이름, 권한 거부, 비행기 모드에서 저장 → 오류와 다시 시도), REEL-R12, R13, SOC-R1, R2, R4(다른 기기의 같은 그룹 멤버에게 보임). [HUMAN-GATE: device]
- [x] **Step 4: 커밋** `feat(reel): 하루 영상 저장·공유와 리액션·댓글 (REEL-R5~R8, R12, R13, SOC-R1, R2, R4)`

### Task 11: M4 완료 판정 [HUMAN-GATE: device]

- [ ] **Step 1:** 완료 판정(설계 8장): 실기기 2대에서 날짜별 합치기 저장, 리액션·댓글.
- [ ] **Step 2:** `superpowers:verification-before-completion`, `superpowers:requesting-code-review`(SECURITY·QUALITY·core-beliefs 기준).
- [ ] **Step 3:** `ARCHITECTURE.md`(`modules/clip-merger`, `src/features/my-records`·`social` 실제 구조)와 `docs/generated/db-schema.md`를 코드에 맞추고, 이 계획 상태를 `완료`로 바꾸고 `plan-cascade`로 M5 계획을 갱신한다.

### Task 12: 올리는 중 표시를 현재 사용자 작업으로만 (#57)

M1이 대기열 작업(`UploadJob`)에 `userId`를 필수로 넣었다. 같은 폰의 다른 사용자 대기 기록이 내 기록에 섞이지 않게 한다.

**Files:**
- Modify: `src/features/my-records/pending.ts`, `pending.test.ts`

**Interfaces:**
- `pendingJobs(jobs: UploadJob[], userId: string): UploadJob[]`, `mergePendingIntoList(rows, jobs, info, userId)`, `mergePendingIntoMonth(rows, jobs, info, month, userId)` — `job.userId === userId`인 것만. 화면(Task 9)은 `useUploadJobs(userId)`로 받은 작업을 넘긴다.

- [x] **Step 1: 실패하는 테스트** `MY-R7: 다른 사용자의 대기열 작업은 올리는 중에 넣지 않음`(목록·캘린더 각각)
- [x] **Step 2:** 구현, `npm test -- src/features/my-records` 통과.
- [x] **Step 3: 커밋** `fix(my-records): 올리는 중 표시를 현재 사용자 작업으로만 (MY-R7, #57)`

### Task 13: 촬영 화면을 열지 않고 오프라인이 되어도 기록하기 (#75)

**Depends on:** M1

M1 촬영 문맥(`useRecordContext`)은 촬영 화면을 열 때만 읽고 쿼리 캐시가 메모리에만 있어, 한 번도 열지 않은 챌린지는 오프라인에서 찍을 수 없다(core-beliefs 11, REC-R6·R14).

- [x] **Step 1:** 고칠 방법(챌린지 탭·상세에서 촬영 문맥 미리 받기 / 쿼리 캐시를 기기에 저장)을 결정 요청으로 정한다. 요청 수·기기 저장 범위가 바뀌므로 사람이 정한다.
- [x] **Step 2:** 정한 방법을 TDD로 구현(테스트 이름 `REC-R6: 촬영 화면을 연 적 없어도 오프라인에서 촬영 문맥이 있음`). ★(보안 검토) "쿼리 캐시를 기기에 저장"을 고르면 저장 키에 사용자 id를 넣고 로그아웃 때 기기 캐시도 지운다(`REC-R6: 로그아웃하면 기기에 저장한 촬영 문맥을 지움`). Step 1 결정 요청에 이 추가 정리를 함께 적는다.
- [x] **Step 3: 커밋** `fix(records): 촬영 화면을 열지 않아도 오프라인 기록 (REC-R6, #75)`

결정(2026-11-27, M4-offline-capture, 선택지 C): 미리 받기와 기기 저장 둘 다. 기기 저장분은 마지막으로 받은 뒤 24시간까지만 쓰고, 키에 사용자 id, 로그아웃 때 삭제. REC-R6 수락 기준과 [ADR-0025](../../design-docs/decisions/ADR-0025-offline-record-context.md)에 반영. 파일: `src/features/records/context-cache.ts`(판단)·`context-cache-instance.ts`(연결)와 테스트, `use-record-context.ts`, `app/(tabs)/index.tsx`(미리 받기), `app/_layout.tsx`(되살리기), `app/(modals)/record/[challengeId].tsx`(24시간 만료), `app/(modals)/settings.tsx`(로그아웃 삭제).

### Task 14: 로그아웃 때 합치기 작업 정리 (보안 검토, #89)

**Depends on:** M1

함께 쓰는 폰에서 A가 합치는 중이거나 ready일 때 로그아웃하면 B에게 A의 합친 영상과 [저장][공유]가 남는다. 로그아웃 정리(`app/(modals)/settings.tsx`)는 대기열·쿼리 캐시·초대 스토어만 비운다.

**Files:**
- Modify: `src/features/reel/merge/runner.ts`, `runner.test.ts`, `app/(modals)/settings.tsx`(로그아웃 정리에 연결)
- Create: `src/features/reel/merge/runner-instance.ts`(앱 전체 실행기 하나 `getMergeRunner`, 로그아웃용 `resetMergeJobs`, `setMergeUser`)와 `runner-instance.test.ts`. Task 9는 이 실행기를 쓰고 세션에 맞춰 `setMergeUser`를 부른다.

**Interfaces:**
- `MergeRunner.reset(): Promise<void>` — 진행 중이면 abort와 `merger.cancel`, ready면 끝으로 처리, `saving`이면 끝을 기다린 뒤, `tempDir` 삭제·`job = null`·다시 시도할 요청 비움.

- [x] **Step 1: 실패하는 테스트** `AUTH-R9: 로그아웃 정리는 진행 중·ready 합치기를 끝내고 임시 폴더를 지움`(ready·downloading 각각 `deleteDir(tempDir)` 1회, store `job` null, 그 뒤 `retry()`가 이전 요청을 돌리지 않음)
- [x] **Step 2:** 구현, 로그아웃 정리(`clearQueue` 앞)에 연결.
- [x] **Step 3: 커밋** `fix(reel): 로그아웃 때 합치기 작업과 임시 폴더 정리 (AUTH-R9)`

---

## 보안 검토

| 위험 | 공격 시나리오 | 대응 | 위치 | 검증 테스트 |
|---|---|---|---|---|
| 내 기록 RPC가 남의 기록 모음을 돌려줌 | 같은 그룹 B가 인자를 바꿔 A의 여러 그룹 기록 모음을 조회 | 기존: 세 RPC 모두 `where r.user_id = auth.uid()`, 다른 user_id 인자 없음 | Task 2, `20261123000301_my_records.sql` | `MY-R1: 세 RPC 모두 A의 기록만, 같은 그룹 B의 기록은 없음`, `MY-R1: 다른 user_id를 받는 인자가 없음` |
| 내 기록 RPC로 남의 `custom_title`이 샘 | 같은 챌린지 참여자 B의 내 제목이 security definer 조인으로 A 결과에 붙거나 행이 늘어남 | ★ `cp.user_id = auth.uid()` 조건 left join | Task 2 Step 1·3 | `MY-R2: 같은 챌린지 B의 custom_title은 A 결과에 나오지 않고 행이 늘지 않음` |
| 새 security definer RPC가 anon에게 열림 | publishable 키로 로그인 없이 RPC 직접 호출, 함수 안 검사가 빠지면 뚫림 | ★ 6개 RPC `revoke … from public, anon` + `grant … to authenticated` | Task 2, Task 3 | `MY-R1: anon은 세 RPC를 부를 수 없음`, `SOC-R4: anon은 toggle_reaction·add_comment·delete_comment를 부를 수 없음` |
| Storage 읽기 범위가 넓어짐 | 나간 그룹에서 남이 올린 영상까지 서명받음 | ★ 본인 소유 객체(`owner = auth.uid()`)만 별도 정책으로 OR, 남의 객체는 그대로 같은 그룹 현재 멤버만(결정 #16, ADR-0021) | Task 2 Interfaces, `20261123000303_records_owner_select.sql` | `MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가` |
| 리액션·댓글이 그룹 밖에서 보이거나 작성됨 | 다른 그룹 사용자가 대상 id로 select하거나 작성 | 기존: select `is_group_member(group_id)`, 쓰기는 RPC, `group_id`는 서버가 계산 | Task 3 | `SOC-R4: 다른 그룹 사용자는 reactions·comments select 0행`, `SOC-R4: 다른 그룹 대상에 toggle_reaction·add_comment는 not_member` |
| 다른 사람 명의로 작성 | 테이블 직접 insert로 `user_id`를 남의 것으로 | 기존: insert·update·delete 정책 없음, RPC가 `auth.uid()`로 저장 | Task 3 | `SOC-R4: 직접 insert는 RLS로 거부`, `SOC-R2: update 0행(정책 없음)` |
| 새 테이블 RLS 누락 | RLS 꺼진 테이블의 모든 행이 읽힘 | 기존: 같은 마이그레이션에서 RLS on, 전수 점검 테스트 | Task 3 Step 3, `supabase/tests/rls-coverage.test.ts` | `RLS: public 스키마 모든 테이블이 RLS on이고 정책 1개 이상` |
| `add_comment` id 재사용으로 남의 댓글 수정 | B가 A의 댓글 id로 `add_comment`를 불러 upsert로 내용을 바꿈 | ★ 같은 id면 작성자·대상이 같을 때만 기존 id 반환, 갱신 없음 | Task 3 Interfaces·Step 1 | `SOC-R2: 남의 댓글 id로 add_comment하면 그 댓글은 바뀌지 않음` |
| `delete_comment` 작성자 확인이 null에서 뚫림 | 탈퇴로 `user_id = null`이 된 댓글을 아무 멤버나 지움 | ★ `is distinct from` 비교 | Task 3 Step 1·3 | `SOC-R2: 작성자가 없는(user_id null) 댓글 delete_comment는 not_author` |
| 하루 영상 대상 위조 | 기록 없는 날·다른 그룹 챌린지를 대상으로 | 기존: 그룹 멤버·기록 존재 확인, 컬럼 조합 검사 | Task 3 | `SOC-R1: 기록 없는 날의 day_reel 대상은 invalid_target`, `SOC-R1: target_type과 맞지 않는 컬럼 조합은 invalid_target` |
| 나간 멤버가 계속 작성 | 나간 사람이 대상 id로 계속 작성 | 기존: RPC가 현재 멤버 확인 | Task 3 | `SOC-R4: 나간 멤버는 새로 남길 수 없고 남긴 것은 남음` |
| 서명 URL이 로그·Sentry에 남음 | 내려받기 오류에 URL이 섞여 Sentry로 감 | 기존: M1 Sentry 정리 함수가 URL 쿼리·Storage 경로 제거, `MergeJob`에 URL 필드 없음 | `src/lib/sentry/scrub.ts`, Task 4 | `QUALITY: 서명 URL 쿼리 제거`, `SEC: Storage URL의 객체 경로(영상 경로)를 지운다` |
| 영상 임시 파일이 기기에 남음 | 취소·실패·강제 종료 뒤 캐시에 영상이 남음 | 기존: 끝나면 `tempDir` 삭제, 앱 시작 때 `merge/` 전체 삭제 | Task 4, Task 5 | `REEL-R13: done·failed·canceled·dismiss 모두 tempDir 삭제`, `REEL-R12: 앱 시작 정리는 merge 폴더 전체를 지움`, `MY-R6: 취소 후 늦게 끝난 내려받기는 상태를 바꾸지 않음` |
| 파일 이름으로 경로 조작 | 제목에 `/`·`\`를 넣어 `outputDir` 밖에 씀 | 기존: 쓸 수 없는 문자를 `_`로 | Task 4 | `REEL-R6: 파일 이름에 쓸 수 없는 문자와 제어 문자는 _` |
| 푸시 data 조작 | 형식이 틀린 `dayKey`로 이상한 경로를 엶 | 기존: zod로 `media_expiring`·날짜 형식만 | Task 6 | `MY-R8: 잘못된 푸시 data는 null` |
| 갤러리 업로드 경로가 생김 | 저장용 `expo-media-library`가 전체 권한을 요청해 갤러리 읽기가 열리고, 그 위로 갤러리 영상을 기록에 넣는 코드가 생겨도 걸리지 않음(risk-scan `app-gallery-picker`는 `expo-media-library`를 잡지 않음) | ★ 쓰기 전용 요청(`requestPermissionsAsync(true)`)을 단위 테스트로 확인, iOS `NSPhotoLibraryAddUsageDescription`만 | Task 8 `native-deps.ts`·`native-deps.test.ts`, `app.json` | `REEL-R6: 저장 권한은 쓰기 전용(writeOnly)으로 요청` |
| 로그아웃 뒤 남의 합친 영상이 다음 사용자에게 남음 | 함께 쓰는 폰에서 A가 합치는 중·ready일 때 로그아웃하면 B에게 A의 mp4와 [저장][공유]가 남음 | ★ 실행기 `reset()`으로 작업 끝내기·`tempDir` 삭제·작업과 다시 시도 요청 비우기, 로그아웃 정리에 연결 | Task 14 | `AUTH-R9: 로그아웃 정리는 진행 중·ready 합치기를 끝내고 임시 폴더를 지움` |
| 같은 폰의 다른 사용자 대기 기록이 내 기록에 섞임 | A의 대기열 기록(챌린지 제목·그룹 이름)이 B의 내 기록에 올리는 중으로 보임 | 기존: `job.userId === userId`만, 화면은 `useUploadJobs(userId)` | Task 12 | `MY-R7: 다른 사용자의 대기열 작업은 올리는 중에 넣지 않음` |
| 기기에 저장한 촬영 문맥이 다음 사용자에게 남음 | Task 13에서 쿼리 캐시 기기 저장을 고르면 A의 챌린지·`custom_title`이 B 화면에 보임 | ★ 기기 저장을 고를 때만: 저장 키에 사용자 id, 로그아웃 때 기기 캐시 삭제(2026-11-27 기기 저장을 골라 넣음) | Task 13 Step 2 | `REC-R6: 로그아웃하면 기기에 저장한 촬영 문맥을 지움` |
| 남의 영상 서명 | 나간 그룹·다른 그룹의 남이 올린 클립 경로로 서명을 받음 | 기존: 경로는 서버 RPC(`day_reel`, `my_day_clips`) 결과에서만, Storage 정책은 같은 그룹 현재 멤버 또는 본인 객체(ADR-0021) | Task 8 `native-deps.ts`, `20261123000303_records_owner_select.sql` | `MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가` |
| 목록 썸네일 서명으로 남의 영상이 읽힘 | 목록 화면이 서명할 `thumb_path`를 바꿔 남의 썸네일 서명을 받음 | 기존: 경로는 `my_records_page`(본인 기록만)에서만, Storage는 같은 그룹 현재 멤버 또는 본인 객체 | Task 9 Step 2, `20261123000301_my_records.sql`, `20261123000303_records_owner_select.sql` | `MY-R1: 세 RPC 모두 A의 기록만, 같은 그룹 B의 기록은 없음`, `MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가` |
| 나간 그룹 하루 영상 화면에서 남의 영상이나 리액션·댓글이 열림 | 나간 사용자가 `reel/[userId]`의 `userId`를 바꾸거나 숨긴 리액션·댓글 칸 대신 RPC를 직접 불러 계속 작성 | 기존: 내 것이면 `my_day_clips`(본인만), 남의 것이면 `day_reel`(비멤버 0행), 작성은 RPC가 현재 멤버 확인 | Task 9 Step 2, Task 10 Step 2, `native-deps.ts` `listClips` | `REEL-R2: 비멤버 0행`, `SOC-R4: 나간 멤버는 새로 남길 수 없고 남긴 것은 남음` |
| 화면 메뉴를 거치지 않고 남의 댓글을 지움 | `CommentSheet`가 내 댓글에만 메뉴를 보여 줘도 남의 댓글 id로 `delete_comment`를 직접 부름 | 기존: 서버가 작성자를 `is distinct from`으로 비교 | Task 10 Step 2, `20261123000302_reactions_comments.sql` | `SOC-R2: 남의 댓글 delete_comment는 not_author`, `SOC-R2: 작성자가 없는(user_id null) 댓글 delete_comment는 not_author` |
| 지운 댓글·다른 그룹 리액션이 화면 조회로 보임 | `CommentSheet`·`ReactionBar`가 테이블을 직접 select해 지운 댓글이나 다른 그룹 행을 받음 | 기존: RLS `is_group_member(group_id)`와 `deleted_at is null` | Task 10 Step 2 | `SOC-R4: 다른 그룹 사용자는 reactions·comments select 0행`, `SOC-R2: 내 댓글 삭제 후 select에서 빠짐` |
| 로그아웃 뒤 전역 합치기 바에 이전 사용자 작업이 남음 | 함께 쓰는 폰에서 A가 로그아웃하면 B 화면 전역 바에 A의 [저장][공유]가 남음 | 기존: 로그아웃 정리의 `resetMergeJobs()`, Task 9는 `getMergeRunner()` 하나만 씀 | Task 9 Step 2, `src/features/reel/merge/runner-instance.ts` | `AUTH-R9: 로그아웃 정리는 앱 전체 실행기의 ready 작업과 임시 폴더를 지움` |
| 스파이크용 임시 화면이 갤러리 영상을 합치기 경로에 넣음(core-beliefs 3) | Task 1 Step 2 실험을 쉽게 하려고 임시 화면이 갤러리에서 영상을 고르고, 그 화면이 커밋되면 카메라 밖 영상이 들어오는 경로가 남음 | 기존: Step 2는 앱 카메라로 찍은 클립만 쓰고 임시 화면은 커밋하지 않음. 커밋되면 risk-scan `app-gallery-picker`가 잡음 | Task 1 Step 2, `scripts/harness/risk-scan.mjs` | `flags gallery picker outside chat photo` |

### 제안하지 않은 것
- (2026-11-26) 합친 mp4·썸네일 이미지 디스크 캐시 암호화·로그아웃 삭제 — 서명 URL이 1시간 뒤 만료되고 쿼리 캐시를 비우면 찾아갈 경로가 없다.
- (2026-11-26) 네이티브 오류 메시지 속 출력 경로 정리 — 실행기가 오류를 코드로만 바꾸고 원문을 저장·전송하지 않는다.
- (2026-11-26) ~~Android `expo-media-library`가 더하는 읽기 권한 막기~~ — 근거(`expo-image-picker`가 이미 사진 읽기 권한을 씀)가 사실과 달라(image-picker는 `READ_EXTERNAL_STORAGE maxSdkVersion=32`만) 브랜치 최종 리뷰 뒤 막았다(`granularPermissions: []`, `android.blockedPermissions`). 결정 기록 2026-11-26 참고.
- (2026-11-27) `setMergeUser`를 세션에 맞추지 않아 이전 사용자 id가 남는 경우 — `my_day_clips`가 `auth.uid()`로만 걸러 남의 영상은 나오지 않는다.
- (2026-11-27) 나간 그룹이면 리액션·댓글 칸을 숨기는 화면 조건 테스트 — 서버가 `not_member`로 거부한다.
- (2026-11-27) 댓글 본문 표시 이스케이프 — React Native `Text`는 마크업을 해석하지 않는다.
- (2026-11-27) `/my-records/[day]` 딥링크 인자 조작 — 본인 기록만 돌려주는 RPC만 부른다.
- (2026-11-27) 리액션·댓글 Realtime 구독 범위 — 계획에 Realtime이 없고, 쓰더라도 RLS를 따른다.
- 댓글·리액션 개수 상한 — 설계·SECURITY.md에 근거가 없고 그룹 멤버만 쓴다.
- `invalid_target`/`not_member` 차이로 대상 존재 추측 — 대상 id가 uuid라 추측할 수 없다.
- 서명 URL 3600초 단축 — REEL-R13에서 정한 값이다.
- 파일 이름의 `custom_title` — REEL-R6 결정이고 본인이 직접 저장·공유할 때만 나간다.
- `expo-media-library` 읽기 API 차단 규칙 — 읽기 용도가 없고 공격 시나리오가 없다.
- 합친 mp4 임시 파일 암호화 — 앱 전용 캐시에 두고 끝나면 지운다.
- `my_records_page` `p_limit` 상한 테스트 — 1~50 자르기가 있고 본인 데이터만 읽는다.

### 사람이 결정할 것·넘길 것
- 나간 그룹의 내 영상 읽기 방식(#16), 나간 그룹의 내 하루 영상 보기(Task 9) — 결정 요청으로 올림. 2026-11-25 둘 다 결정됨(결정 기록 참고).
- M5로 넘김: #27
- 2026-11-26 재검토(Task 8·9·10·12·13): 사람이 결정할 것 없음. M5로 넘길 것은 #27과 같음.
- 2026-11-27 재검토(Task 9·10, 브랜치 `m4/records-screens`): ★ 보완 없음. 사람이 결정할 것 1건(다른 멤버의 하루 영상에도 저장·공유를 둘지, 결정 M4-남의-하루영상-저장공유) — Task 10 Step 1만 답 대기. M5로 넘길 것은 #27과 같음.
- 2026-11-27 결정 M4-남의-하루영상-저장공유 답(M4-reel-share-own A, 사람): 모든 멤버의 하루 영상에 저장·공유를 둔다. 남의 영상이 그룹 밖으로 나갈 수 있음을 알고 허용함(보안 경계는 그대로: 서명 경로는 `day_reel` 결과에서만, 비멤버는 0행).
- 2026-11-27 재검토(Task 1 Step 2~4, 브랜치 `m4/clip-spike-close`): ★ 보완 없음, 사람이 결정할 것 없음. 넘길 것: Step 2·3 결과로 Task 8 네이티브 코드가 바뀌면(Android 출력 옵션, Media3 버전, 무음 처리) 그 PR에서 `report M4`로 "갤러리 업로드 경로가 생김"(모듈에 매니페스트·새 권한이 없는지, `app-permissions.test.ts` 통과)과 네이티브 오류 원문(로컬 경로)이 오류 코드로만 쓰이는지를 다시 본다. `expo.autolinking.exclude`에서 `clip-merger`를 빼는 PR은 빌드 결과 매니페스트 권한이 그대로인지 본다(#32 #36 범위). 같은 단계 안의 조건부 확인이라 후속 이슈는 만들지 않음.

## 반영하지 않은 제안과 이유
- #57 — 계획 Task 12(M4-T12)에 넣음. 2026-11-27 같은 PR에서 고침(결정 M4-pr90).
- #75 — 계획 Task 13(M4-T13)에 넣음. 2026-11-27 결정(선택지 C)을 받아 같은 PR에서 고침.
- #89 — 계획 Task 14(M4-T14)에 넣음. 2026-11-27 같은 PR에서 고침(결정 M4-pr90).

## 다음 단계에 넘기는 것(인터페이스)
- DB: RPC `my_records_page`, `my_records_by_month`, `my_day_clips`, `toggle_reaction`, `add_comment`, `delete_comment`. 테이블 `reactions`, `comments`(`user_id` null 가능, `author_deleted`, `deleted_at`). Storage `records` select는 같은 그룹 현재 멤버 또는 본인이 올린 객체(`records_objects_select_own`, ADR-0021). Edge Function `sign-my-clips`는 없다.
- M5가 할 것: `reactions`·`comments`·`my_*` 조회에 차단 제외(SOC-R6, R12)와 `hidden_contents`(SOC-R14) 반영, 탈퇴 시 `comments.user_id = null`·`author_deleted = true`(SOC-R13), `delete_record`(REC-R12) 뒤 `myRecordsKeys.all` 무효화(리액션·댓글은 FK cascade로 지워짐), 신고 메뉴를 `ReactionBar`/`CommentSheet` 길게 누르기에 추가.
- 앱: `src/features/reel`의 `createMergeRunner`, `useMergeJobStore`, `mergeFileName`, `cleanupStaleMergeDirs`; `src/features/my-records`의 `myRecordsKeys`, `parseExpiringPush`; `src/features/social`의 `SocialTarget`, `ReactionBar`, `CommentSheet`, `socialKeys`.
- 네이티브: `modules/clip-merger`의 `merge`, `onProgress`, `cancel`, 오류 코드 `E_MERGE_FAILED`·`E_NO_SPACE`·`E_CANCELED`. JS는 `merge`, `cancel`, `addProgressListener`. 네이티브 모듈은 `requireOptionalNativeModule`로 불러 없으면 `merge`가 `E_MERGE_FAILED`로 거부한다(앱이 죽지 않음). 앱 쪽 어댑터는 `src/features/reel/merge/native-deps.ts`의 `createNativeMergeDeps({ client, getUserId })`(Task 9가 연결). 기기 확인 전까지 `package.json` `expo.autolinking.exclude`로 자동 연결에서 뺐다(`modules/clip-merger/README.md`).

## 진행
- 2026-11-23: 계획 작성.
- 2026-11-25: 작업자(브랜치 `m4/my-records-reel`)가 앞 작업 반영(`docs(m4): 앞 작업 반영`), 구현 전 보안 검토(★ 4건 반영), Task 2~7과 Task 1 Step 1·5를 Task별 구현·리뷰로 끝냄. 브랜치 전체 리뷰의 지적 6건(날짜 클립 행 타입 null, 공백 문자만 있는 댓글 DB 거부, 정리 전 진행 중 작업 대기, clip-merger 자동 연결 제외, 내 기록 조회 인덱스, 기타)을 고침. 검증: Jest 387, test:db 234, typecheck·lint 통과.
- 2026-11-25: 남은 것 — Task 2의 Storage 본인 읽기 정책·`MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가` 테스트·`design.md` Storage 문단(결정 #16 대기), Task 1 Step 2~4와 Task 8(기기 확인 대기), Task 9·10(M2 화면 의존), Task 11(완료 판정 게이트). Task 11 Step 3의 `ARCHITECTURE.md` 갱신은 같이 도는 M1 작업자(M1-T18)와 같은 파일이라 완료 판정 때 한다. `docs/generated/db-schema.md`는 다시 만듦.
- 2026-11-25: PR #37 머지 뒤 결정 #16을 반영해 Task 2를 마침(Storage 본인 select 정책 `20261123000303`, `MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가`, `design.md` 데이터 절, `SECURITY.md` 영상 줄, ADR-0021). 나간 그룹의 내 하루 영상 보기 결정은 Task 9 Step 2에 적음.
- 2026-11-26: 작업자(브랜치 `m4/clip-merger`)가 앞 작업 반영(Task 12·13 추가), 구현 전 보안 검토(★ 3건: Task 8 쓰기 전용 테스트, Task 13 조건, Task 14 추가), Task 8 Step 1·3(네이티브 진행률·취소·한 번에 하나·무음 채우기·`E_NO_SPACE`, `native-deps.ts`, `app.json` 권한)을 구현·Task 리뷰·브랜치 최종 리뷰로 끝냄. 최종 리뷰 지적(Android 미사용 읽기 권한, 모듈 없을 때 시작 크래시, 시작 전 취소 유실, 틀린 주석)을 고침. Task 1 Step 2~4, Task 8 Step 2는 `출시 전` 게이트로 남김. 컴파일은 못 함(Xcode·Android SDK 없음).
- 2026-11-27: 결정 M4-pr90(수정)에 따라 같은 브랜치에서 Task 12(#57, 올리는 중은 현재 사용자 작업만), Task 14(#89, 로그아웃 때 합치기 정리 `resetMergeJobs`), Task 13(#75, 결정 M4-offline-capture C: 챌린지 탭 미리 받기 + 기기 저장 24시간, 로그아웃 삭제)을 TDD로 끝냄. 구현 후 보안 확인: 구현됨 20 / 전체 20.
- 2026-11-27: 작업자(브랜치 `m4/records-screens`)가 앞 작업 반영(#90 #92), 구현 전 보안 검토(★ 없음, 사람이 결정할 것 1건), Task 9(내 기록 탭·캘린더·목록·날짜 상세·전역 합치기 바·내 하루 영상 경로)와 Task 10 Step 2의 하루 영상 대상 리액션·댓글을 Task별 구현·리뷰·브랜치 최종 리뷰로 끝냄. 리뷰 지적(오프라인 올리는 중, 바가 머리줄을 가림, 리액션 연속 누름·실패 뒤 다시 읽기, 세션 변경 시 합치기 정리)을 고침. 게이트 M4-T9-S1 완료. 결정 M4-reel-share-own(A)을 받아 Task 10 Step 1(하루 영상 [다시 보기][저장][공유])도 끝냄.
- 2026-11-27: 같은 브랜치에서 main 병합(M3 #109, M2 #105), #105 뒤로 미뤘던 Task 9 Step 2(만료 예고 푸시 연결 확인)와 Task 10 Step 2(채팅 메시지 리액션·댓글)를 끝냄. 리뷰 지적(묶음 키가 메시지 목록 전체에 묶여 새 메시지 뒤 토글이 무시되고 매번 전체 재조회)을 고침.
- 2026-11-27: 작업자(브랜치 `m4/clip-spike-close`)가 앞 작업 반영(#105~#141, 반영할 변화 없음), 구현 전 보안 검토(Task 1 Step 2~4, ★ 없음). Task 1 Step 2·3은 `출시 전` 게이트(#30 #31)라 넘김. Step 4는 기기 결과가 있어야 쓰므로 게이트 표시를 달았다(M4-T1-S4, #145). 코드 변경 없음.

## 알게 된 것
- 2026-11-25: 이 PC에는 Xcode·Android SDK가 없어 `modules/clip-merger`의 Swift·Kotlin 코드는 컴파일하지 못했다. 손으로 쓴 Expo 템플릿 구조이고 Media3는 `1.8.0`. 기기 확인 때 볼 것: 빌드 성공, Android 세로 출력이 1280×720+회전 메타데이터로 나오는지(그러면 `setPortraitEncodingEnabled` 계열 옵션), Media3 1.8에서 deprecated인 `EditedMediaItemSequence(items)`·`experimentalSetForceAudioTrack`, 모든 클립이 무음일 때 iOS는 오디오 트랙을 빼고 Android는 무음 트랙을 넣는 차이, Swift 6 모드면 `exportAsynchronously` 클로저 Sendable 오류 가능.
- 2026-11-25: 합치기 실행기는 취소·실패 때 상태를 바로 바꾸고, 임시 폴더 삭제만 진행 중인 makeDir·내려받기·합치기가 끝날 때까지(최대 10초, `CLEANUP_WAIT_MS`) 기다린다. 스파이크 네이티브 모듈에는 아직 `cancel`이 없어서, 10초를 넘는 합치기는 앱 시작 정리(`cleanupStaleMergeDirs`)가 남은 파일을 지운다. Task 8에서 네이티브 `cancel`을 넣으면 이 경로는 줄어든다.
- 2026-11-25: Task 8/9의 내려받기 어댑터는 HTTP 403이면 숫자 `status: 403`을 가진 오류로 거부하고, 오류 메시지에 URL을 넣지 않아야 한다(`isHttp403`, `classify-error.ts`). abort·cancel은 쓰기를 멈춘 뒤 settle해야 한다.
- 2026-11-25: Postgres `trim()`은 ASCII 공백만 지운다. 댓글은 `add_comment`가 앞뒤 `\s`·U+3000·U+00A0을 정규식으로 떼고 저장하며, 테이블 check도 같은 기준이다. 앱 `commentSchema`·`remainingChars`는 DB `char_length`와 같게 코드포인트(`Array.from`)로 센다.
- 2026-11-25: PGlite(PostgreSQL 18.7)는 `unique nulls not distinct`를 지원한다.
- 2026-11-25: 커밋 훅의 typecheck는 작업 트리 전체를 보므로 구현 에이전트를 병렬로 돌리면 서로의 작업 중 파일 때문에 커밋이 막힌다. 구현은 한 번에 하나씩.
- 2026-11-26: (#76에서 옮김) 이 PC(Windows)에서 Android 개발 빌드는 경로 260자 제한에 걸린다. 짧은 경로로 복사하고 C++ 산출물 폴더를 옮겨 빌드한다(M1 계획 "알게 된 것" 2026-11-25). Task 1·8 기기 확인 때 참고.

- 2026-11-26: iOS `AVAssetExportSession.progress`는 KVO를 지원하지 않고 `states(updateInterval:)`는 iOS 18 이상이라(최소 16.4) 0.1초 `DispatchSourceTimer` 폴링으로 진행률을 보낸다(Task 8 Step 1 문구의 "KVO/`states`" 대신).
- 2026-11-26: `expo-media-library` 58은 루트 `saveToLibraryAsync`가 런타임에 throw한다. 저장은 `Asset.create(uri)`, 권한은 `requestPermissionsAsync(true, ['video'])`(Android는 writeOnly면 granular 권한을 요청하지 않음). 플러그인은 기본으로 `READ_MEDIA_*`·`READ_EXTERNAL_STORAGE`·`requestLegacyExternalStorage`를 넣으므로 `granularPermissions: []`와 `android.blockedPermissions`로 읽기 권한을 막았다.
- 2026-11-26: `expo-file-system` 58 내려받기 실패 메시지는 iOS `response has status 403`, Android `response has status: 403`이다. 어댑터가 숫자를 뽑아 URL 없는 새 오류(`status`)로 바꾼다.
- 2026-11-26: 네이티브 `merge`는 백그라운드 큐에서 시작돼 JS의 `cancel`이 시작보다 먼저 도착할 수 있다(순서 보장 없음). 어댑터가 취소 요청을 기억했다가 첫 진행률 이벤트에 한 번 더 보낸다. 진행률 없이 끝나면 다시 보내지 못하고, 그 결과는 실행기가 버린다.
- 2026-11-26: 기기 확인 때 볼 것(추가): Media3 `getProgress(ProgressHolder)`, `Transformer.cancel()` 뒤 리스너 호출 여부, 백그라운드에서 부르는 Expo `sendEvent`, `Asset.create`가 `file://`를 받는지, 모듈 내려갈 때(`OnDestroy`) 정리 없음, Android 오류 메시지 원문(로컬 경로)이 JS로 넘어감(실행기는 코드로만 씀).

- 2026-11-27: TanStack Query `setQueryData`·`prefetchQuery`로 넣은 쿼리는 관찰자가 없으면 기본 `gcTime`(5분) 뒤 사라진다. 촬영 문맥은 `setQueryDefaults(['records','context'], { gcTime: 24시간 })`로 남긴다. Jest에서는 24시간 gc 타이머가 프로세스를 붙잡으므로 테스트 끝에 `client.clear()`.
- 2026-11-27: 오프라인 콜드 스타트에서는 `useProfileQuery`가 paused라 AuthGate가 스피너에 머문다(`app/_layout.tsx:79`). 촬영 문맥만 기기에 저장해서는 재시작 오프라인 촬영이 되지 않는다(#106).
- 2026-11-27: 로그아웃 레이스(정리 전에 시작한 읽기가 늦게 끝나 다시 저장)는 `ContextCache.epoch()` 세대 번호로 막는다.
- 2026-11-27: TanStack Query v5 `useMutation`의 `scope.id`가 같은 뮤테이션은 앞의 것이 끝날 때까지 시작하지 않는다(대기 중 isPaused). 낙관적 갱신을 mutationFn 안에 두면 두 번째 누름의 화면 반영이 늦어진다(#112).
- 2026-11-27: 루트 레이아웃에 합치기 바를 흐름으로 두면 화면의 `SafeAreaView`(react-native-safe-area-context)는 실제로 겹치는 만큼만 상단 여백을 붙인다(정적 판단, 기기 E2E #34에서 확인).
- 2026-11-27: 나간 멤버는 `challenges_select`(`is_group_member`, `left_at is null`)로 챌린지 행을 읽지 못한다. 하루 영상 화면의 멤버 판정(`fetchIsMember`)은 이것으로 false가 된다.

## 결정 기록
- 2026-11-23: 나간 그룹의 내 클립 서명은 Edge Function `sign-my-clips` 대신 Storage `records` select 정책에 `owner = auth.uid()`를 더해 해결한다(본인이 올린 객체만 읽음, PGlite로 검증 가능, 서버 함수 하나 줄임). 10-my-records `design.md`를 고친다. 물을 것 3에서 확인받는다.
- 2026-11-23: 리액션·댓글 대상 키는 `target_id` 하나 대신 타입별 FK 컬럼(`record_id`, `message_id`, `reel_user_id`+`reel_challenge_id`+`reel_day_key`)으로 둔다. 기록·메시지가 지워지면 cascade로 같이 지워지고, 유일 제약은 `unique nulls not distinct`로 건다.
- 2026-11-23: 리액션·댓글 쓰기는 RLS insert 정책 대신 security definer RPC로만 한다(그룹 id를 대상에서 서버가 계산해 위조를 막음). 댓글은 클라이언트 id로 재요청에 안전하게 한다(core-beliefs 11).
- 2026-11-23: 합치기 상태에 `ready`(합친 뒤 저장/공유 선택 대기)와 요청 `intent`(`save`·`share`·`ask`)를 더한다. 날짜 전체 합치기는 합친 뒤 고르고(MY-R5), 하루 영상은 누른 버튼대로 바로 진행한다(REEL-R5).
- 2026-11-23: `my_records_page` 커서는 `(captured_at, id)` 두 값으로 한다(같은 시각 기록 누락 방지).
- 2026-11-23: 캘린더는 일요일 시작이고, 올리는 중 표시는 `rejected`를 뺀 대기열 기록만 넣는다.
- 2026-11-25 plan-cascade(#1): Task 2의 새 헬퍼 `supabase/tests/helpers/seed.ts`를 빼고 M1의 `db.seedGroup`·`fixtures.ts`(`makeChallenge`, `addMember`, `kst`, `recordAt`)를 쓰도록 바꿈. 근거: `supabase/tests/helpers/db.ts`, `fixtures.ts`
- 2026-11-25 plan-cascade(#1): 테스트 헬퍼 이름을 실제 모양(`createTestDb()`가 돌려주는 객체의 메서드)으로 고침. 근거: `supabase/tests/helpers/db.ts:12`
- 2026-11-25 plan-cascade(#1): 만료 예고 푸시 payload를 가정에서 확정으로 바꿈. 근거: `supabase/migrations/20261123000105_media_expiring.sql:32`
- 2026-11-25 plan-cascade(#1): `records`(`media_expired_at`, `video_path` null 가능), `messages`, `UploadJobState`(`pending`·`uploading`·`stalled`·`rejected`), `src/features/reel`(`formatOverlay`, `createPlayerQueue`, `hasReelEntry`), `displayTitle`, `dayKeyOf`·`currentDayKey`·`addDays`는 계획과 코드가 같아 그대로 둠. Task 9의 `src/features/records/use-upload-queue.ts`는 M1-T16에서 생기므로 Task 9 때 다시 확인한다.
- 2026-11-25 plan-cascade(#2, #25): 하네스 PR. 이 계획에 반영할 변화 없음.
- 2026-11-25 plan-cascade(in): 열린 `fix-in:M4` 이슈 없음.
- 2026-11-25 보안 검토: Task 4 테스트 이름 `REEL-R6: 쓸 수 없는 문자 …`에 표 구분자 `|`가 들어 있어 `REEL-R6: 파일 이름에 쓸 수 없는 문자와 제어 문자는 _`로 바꿈(계획 결함, 검사 대상 문자는 그대로).
- 2026-11-25: Storage 본인 읽기 정책은 보안 경계 변경이라 결정 요청(#16)을 올리고 넣지 않았다. Task 2는 RPC 3개·테스트·`design.md`(RPC 시그니처, 깊이 열)만 했다. 커밋 `90644d8` 제목의 "Storage 본인 읽기"는 브리프 문구 그대로라 실제와 다르다.
- 2026-11-25: 작업자 판단(수락 기준 안): `my_records_page`의 `p_limit` null은 50. `add_comment`의 `p_id` null이면 서버가 새 id. 이미 지운 내 댓글을 다시 지워도 성공, 나간 작성자도 자기 댓글은 지울 수 있음(SOC-R2 "작성자는 자기 댓글을 지울 수 있다"). 활동 소식 메시지도 리액션·댓글 대상. 합치기 저장(`saving`) 중에는 취소를 받지 않음(취소 버튼은 "합치는 동안", 저장 파일 손상 방지). `dismiss()`는 ready에서 임시 폴더를 지우고 작업을 비움. 다시 시도할 요청이 없으면 `retry()`가 오류. `my_challenge_cards`에 없는 챌린지의 대기열 기록은 올리는 중 목록에서 뺌(끝났거나 나간 챌린지라 서버가 어차피 거부). `socialErrorMessage`의 `invalid_comment`는 댓글 길이 문구, `invalid_reaction`은 "잠시 후 다시 시도해 주세요"를 재사용(새 문구 없음). 내려받기 순번은 1부터. `listClips`·`signUrls` 실패는 `download_failed`.
- 2026-11-25 결정(#16, 사용자): 나간 그룹의 내 영상 읽기는 A안. Storage `records` select에 `owner = auth.uid()`를 OR로 더하고 Edge Function `sign-my-clips`는 만들지 않는다. 수락 기준·core-beliefs는 바뀌지 않는다. ADR-0021. 머지된 `301`은 고치지 않고 새 마이그레이션 `303`에 별도 정책으로 둔다.
- 2026-11-25 결정(사용자): 나간 그룹의 내 하루 영상 보기는 A안. 나간 그룹이면 하루 영상 화면이 `my_day_clips`(해당 챌린지 행만)로 내 영상만 재생한다. `records_select`·`day_reel` 접근 규칙은 바꾸지 않고, 나간 그룹에서는 리액션·댓글 칸을 보이지 않는다. MY-R4 유지. 구현은 Task 9.
- 2026-11-25 게이트(사용자): M4-T1-S2·S3, M4-T8-S2, M4-T11은 나중에(Mac·아이폰·안드로이드를 준비하는 날 함께). 그동안 Task 8 코드는 계속 써도 되고 합치기 방식 확정만 미룬다. 이슈 #30 #31 #32 #36은 그대로 둔다.
- 2026-11-25: 컴파일 확인 전 네이티브 모듈이 다른 단계의 기기 빌드를 깨지 않도록 `package.json`에 `expo.autolinking.exclude: ["clip-merger"]`를 넣었다. Task 1 기기 확인 때 빼고 빌드한다.
- 2026-11-26 plan-cascade(#37, #40): M4 자기 PR. 계획에 이미 기록돼 반영할 변화 없음.
- 2026-11-26 plan-cascade(#62): `app/(tabs)/my-records.tsx`는 M1이 자리 화면으로 만들어 Task 9 Files를 Create에서 Modify로 옮김. 기록 INSERT 뒤 무효화는 `use-upload-queue.ts`를 고치지 않고 records 공개 API `useOnRecordsUploaded`로 구독하게 바꿈. 대기열 작업은 `useUploadJobs(userId)`로 받음. 근거: `app/(tabs)/my-records.tsx`, `src/features/records/index.ts:11`
- 2026-11-26 plan-cascade(#62, #76): 앱은 생성 타입 제네릭 대신 기능별 zod 파서를 쓴다. Task 9 Step 1의 타입 재생성은 그대로 두고, Task 9 조회 결과도 zod로 파싱한다. 근거: PR #62·#76 "계획 대비 달라진 점"
- 2026-11-26 plan-cascade(#72): 마이그레이션을 더하면 `scripts/db-generated-sync.test.ts`가 `docs/generated` 재생성을 요구한다. 301~303은 이미 반영돼 있어 고칠 것 없음. 근거: `docs/generated/db-schema.md:27`
- 2026-11-26 plan-cascade(#49, #67, #68, #69, #71, #84): M3·M1 후속·스펙 수정. 이 계획에 반영할 변화 없음.
- 2026-11-26 plan-cascade(#82): `출시 전` 라벨이 붙은 device·mac 게이트는 묻지 않고 넘어간다. #30 #31 #32 #34 #35 #36에 라벨이 있다. 계획 내용은 바뀌지 않음.
- 2026-11-26 plan-cascade(#57): Task 12에 넣음.
- 2026-11-26 plan-cascade(#75): Task 13에 넣음(고칠 방법은 Task 13 Step 1 결정 요청).

- 2026-11-26 작업자 판정(계획 결함·수락 기준 안): 저장은 `Asset.create`(위 알게 된 것). `listClips`는 날짜 전체면 `my_day_clips`, 하루 영상이 내 것이면 `my_day_clips`의 그 챌린지 행(나간 그룹 결정 2026-11-25와 같음), 남의 것이면 `day_reel`. `app.json` `expo-media-library` 플러그인은 `savePhotosPermission`(계획 문구)만 쓰고 `photosPermission`은 두지 않는다(`expo-image-picker` 문구 유지).
- 2026-11-26 작업자 판정: `native-deps.ts`의 `expo-media-library` import 한 줄에 `eslint-disable-next-line no-restricted-imports`(저장 전용)를 둔다. 계획이 저장에 이 모듈을 정했고 줄 단위라 다른 파일은 계속 막힌다. 읽기 API 감시는 후속 #88.
- 2026-11-26 작업자 판정(보안 축소): Android 매니페스트의 쓰지 않는 미디어 읽기 권한을 막았다. 보안 표 "갤러리 업로드 경로" 행의 "쓰기 전용 권한"을 구현하는 것이고, 보안 검토 "제안하지 않은 것"의 근거가 사실과 달랐다. 되돌리기 쉬움(`app.json` 두 곳).
- 2026-11-26 작업자 판정: 네이티브 모듈을 `requireOptionalNativeModule`로 불러 자동 연결에서 빠진 동안에도 import로 앱이 죽지 않게 했다. 모듈이 없으면 합치기는 `merge_failed`로 끝난다.
- 2026-11-26 게이트: M4-T1-S2·S3, M4-T8-S2는 이슈(#30 #31 #32)에 `출시 전` 라벨이 있어 묻지 않고 넘김(ADR-0023). Task 1 Step 4는 그 결과가 있어야 해서 남김.
- 2026-11-26: 구현 후 보안 확인의 누락 3건(Task 12·13·14 몫)은 이번 범위(Task 1·8) 밖이라 `미룸`으로 두고 이슈를 붙임(#57 #75, Task 14는 새 후속 #89 fix-in:M4). 표에 없던 지적(Android 읽기 권한 차단을 지키는 테스트)은 `app-permissions.test.ts`로 고침.
- 2026-11-27 결정 M4-pr90: PR #90에서 보안 미룸 3건(#89 #57 #75)을 고친다. 새 의존성 `expo-media-library`(쓰기 전용)·`expo-sharing`은 사람이 확인함.
- 2026-11-27 결정 M4-offline-capture(C): 챌린지 탭에서 촬영 문맥을 미리 받고 기기에 저장한다. 기기 저장분은 받은 뒤 24시간까지만, 키에 사용자 id, 로그아웃 때 삭제. 기록 제한 최종 판정은 DB. ADR-0025(0024는 m2 PR #105가 씀), REC-R6에 기준 3줄 추가.
- 2026-11-27 작업자 판정(결정 안의 세부): 미리 받기는 끝나지 않은(`end_date >= 오늘`) 참여 챌린지만, 5분 안에 받은 것은 건너뜀. 로그인 사용자를 되살릴 때 다른 사용자의 기기 저장분도 지움(로그아웃 버튼 없이 세션이 바뀐 경우). 촬영 화면은 받은 지 24시간 지난 메모리 문맥도 쓰지 않음(오프라인이면 읽기 실패 안내).
- 2026-11-27 plan-cascade(#90): M4 자기 PR(Task 8·12·13·14). 진행·결정 기록에 이미 있어 반영할 변화 없음. 근거: PR #90 본문
- 2026-11-27 plan-cascade(#92): M3 cron 게이트 정리. 이 계획에 반영할 변화 없음.
- 2026-11-27 plan-cascade(in): 열린 `fix-in:M4` 이슈 없음. 닫힌 게이트 이슈 없음(#30~#36 모두 열림). Task 9·10이 의존하는 M2-T13·T14는 PR #105(열림)에 있고 아직 main에 없다.
- 2026-11-27 결정 M4-T9T10-M2의존(A, 조정자): M2 PR #105 위에 쌓지 않고 main 위에서 M2와 무관한 부분(내 기록 탭·캘린더·날짜 상세·합치기 바·하루 영상 리액션·댓글)만 만든다. 만료 예고 푸시 탭 연결과 채팅 메시지 리액션·댓글은 새 Task 없이 해당 Step을 체크하지 않고 남긴다. 채팅 메시지 행·푸시 처리기 파일은 건드리지 않는다.
- 2026-11-27 게이트 M4-T9-S1 완료(조정자): 호스팅에 301·302·303 적용, 타입은 main `src/lib/database.types.ts`(#70)에 이미 반영. #33 닫힘.
- 2026-11-27 작업자 판정(화면 문구): 스펙에 없는 화면 문구는 작업자가 정하고 미룬 결정 #110으로 올림(#102 선례). 문구 파일 `src/features/my-records/strings.ts`, `src/features/reel/merge/bar-strings.ts`, `src/features/social/strings.ts`.
- 2026-11-27 작업자 판정: 내 하루 영상(`userId === 나`)은 늘 `my_day_clips`의 그 챌린지 행으로 재생하고 입력 항목은 행의 `fields`를 쓴다(`src/features/reel/my-day-reel.ts`, `native-deps.ts` listClips와 같은 규칙). 리액션·댓글 칸은 그 챌린지 그룹의 현재 멤버일 때만(판정 실패도 숨김) 그린다.
- 2026-11-27 작업자 판정: 전역 합치기 바는 덮개(absolute)가 아니라 루트 레이아웃 맨 위 줄에 두어 화면을 밀어낸다(뒤로 버튼·탭 전환을 가리지 않음). 앱 안 알림은 바 자리에 몇 초 보이는 안내(빠진 개수가 있으면 7초).
- 2026-11-27 작업자 판정: 내 기록 탭은 서버 조회가 대기·실패여도 캘린더 틀·달 넘기기·올리는 중 항목을 그리고 안내는 그 안에 둔다(MY-R7, `screen-state.ts`). 끝난 챌린지·나간 그룹의 대기열 기록은 2026-11-25 판정대로 올리는 중에서 빠진다.
- 2026-11-27 작업자 판정: 리액션 토글은 대상별로 순서대로 보내고(TanStack `scope`), 성공·실패 모두 다시 읽어 서버 값에 맞춘다. 댓글 재시도는 같은 본문일 때만 같은 클라이언트 id.
- 2026-11-27 작업자 판정(보안 보강): 로그아웃 버튼 없이 세션이 바뀌어도(`useResetOnUserChange`) 합치기 작업과 임시 폴더를 지운다(`resetMergeJobsSafely`, 브랜치 최종 리뷰 지적).
- 2026-11-27 결정 M4-reel-share-own(A, 사람): 모든 멤버의 하루 영상(내 것·남의 것)에 [저장]·[공유]를 둔다. 계획 그대로, REEL-R5~R7 변경 없음. 남의 영상도 주인 모르게 그룹 밖으로 보낼 수 있다는 결과를 알고 골랐다.
- 2026-11-27 작업자 판정: 하루 영상 파일 제목은 보는 사람 기준 `custom_title ?? title`(`challenge_participants`는 `user_id = 나`로만 읽음), 제목을 못 읽으면 "하루 영상". [다시 보기]는 화면 아래 버튼 하나로 합치고(플레이어 안 버튼 제거) 재조회 없이 플레이어만 다시 그린다(오프라인에서도 되게, 만료 URL은 재발급). 모든 클립이 만료면 저장·공유 비활성, 권한 거부는 전역 바의 [설정 열기].
- 2026-11-27 작업자 판정: 만료 예고 푸시 연결(Task 9 Step 2)은 M2 `routeForPush`(payload zod 검증)가 `/my-records?day=`로 보내고 내 기록 탭이 그 파라미터로 달·날짜를 고르므로(탭이 열려 있어도) 코드를 더하지 않는다. 기기 확인은 #34.
- 2026-11-27 작업자 판정(채팅 메시지 리액션·댓글): 말풍선 아래에 개수가 1 이상인 리액션 칩과 댓글 칩, 항상 보이는 [반응] 버튼을 두고 6종과 댓글은 시트로 연다(길게 누르기는 쓰지 않음, 접근성 동작 '반응 남기기'·'댓글 보기'). 서버에 저장된 메시지와 활동 소식만 대상. 리액션·댓글 수는 그룹 기준 고정 키 하나로 화면의 메시지 id 묶음을 `.in()`으로 읽고(100개씩), 새 메시지는 새 id만 추가로 읽는다. 폴링·새 Realtime은 없고 다른 사람의 새 리액션은 포커스·재진입 때 보인다. 토글은 값을 아직 못 읽었어도 서버를 부르고 다시 읽는다(하루 영상도 같음).

- 2026-11-27 plan-cascade(#105 #109 #131 #140 #141): M2 함께 하기·M3 챙겨주기 화면·알림 확인·M2 만들기 문구·M5 프로필 수정과 truncate 회수. M4 Task 1이 쓰는 이름·마이그레이션(3xx)·모듈 바뀜 없음. 반영할 변화 없음.
- 2026-11-27 plan-cascade(#113): 이 단계 Task 9·10 PR. 인계 기록은 이미 이 계획에 있음. 반영할 변화 없음.
- 2026-11-27 plan-cascade(#132 #135 #136): M5 영상 정리(`20261123000403`·`404`)와 `app-permissions.test.ts` 보강, #88 고침(`native-deps.ts` 사진 라이브러리 읽기 검사), DB 타입 재생성. `modules/clip-merger`와 Task 1 Step 2~4 방법은 그대로. 후속 #88은 닫힘.
- 2026-11-27 plan-cascade(in): 열린 `fix-in:M4` 이슈 없음. 닫힌 게이트 이슈 없음(#30 #31 #32 #34 #35 #36 열림).
- 2026-11-27 작업자 판정(계획 결함): Task 1 Step 4(결과 기록)는 Step 2·3 기기 결과가 있어야 쓸 수 있는데 게이트 표시가 없어 상황판에 코드로 할 일이 남은 것처럼 보였다. Step 4에 `[HUMAN-GATE: mac, device]`를 달고(게이트 M4-T1-S4) 기기 확인 날 Step 2·3과 함께 처리한다. 번호·내용은 그대로.

## 막힌 것 / 물을 것
- 2026-11-23 계획 작성:
  1. 리액션·댓글 푸시: 08-social 수락 기준과 ADR-0008 표에 리액션·댓글 푸시가 없다. 그래서 이 계획은 `send-push`를 부르지 않는다. 보내야 하면 SOC 요구사항과 ADR-0008에 기준(문구, 묶기, 채팅 알림 끄기에 따를지)을 먼저 정해 주세요.
  2. 기록(`record`) 대상 리액션·댓글의 화면 위치: 08-social 설계는 "기록 카드"에 붙인다고 하지만, 다른 멤버의 기록은 하루 영상 플레이어에서만 보인다. 플레이어에서 지금 재생 중인 클립에 붙일지, 기록 대상 UI는 두지 않고 하루 영상 대상만 쓸지 정해 주세요. 답이 오기 전에는 DB·로직만 만들고 UI는 하루 영상·메시지 대상만 붙인다.
  3. 나간 그룹의 내 클립 서명 방식을 Storage 본인 select 정책으로 바꾸는 결정(결정 기록 첫 줄)이 괜찮은지 확인해 주세요. 괜찮으면 ADR을 남긴다.
  4. 하루 영상 기록이 나중에 모두 지워진 경우(08-social 엣지 케이스) 그 하루 영상의 댓글·리액션: 이 계획은 행을 남기되 진입점이 없어 보이지 않게 둔다(REEL-R9). 지워야 하면 알려 주세요.
- 2026-11-25: 1~4를 이슈로 옮김: #14 #15 #16 #17. 본문은 이슈가 원본.
- 2026-11-25 작업자: 결정 대기 #16, 나간 그룹의 내 하루 영상 보기(Task 9, 결정 요청 보냄). 게이트 #30 #31 #32 #33 #34 #35 #36. 후속 #27.
- 2026-11-25: #16과 나간 그룹 하루 영상 보기는 결정됨(결정 기록). 구현 후 보안 확인: 구현됨 15 / 전체 16, 미룸 1(갤러리 #32). 남은 것은 게이트 #30 #31 #32 #33 #34 #35 #36, 후속 #27.
- 2026-11-26 작업자: 남은 게이트 #30 #31 #32 #33 #34 #35 #36, 후속 #27 #88 #89, Task 12(#57)·13(#75)·14(#89)는 이번 범위 밖. 구현 후 보안 확인: 구현됨 17 / 전체 20, 미룸 3(#89 #57 #75).
- 2026-11-27 작업자: Task 13 리뷰에서 오프라인 콜드 스타트는 AuthGate·챌린지 카드가 네트워크를 기다려 촬영 화면까지 못 간다는 지적 → 보관 데이터 범위 결정이 필요해 후속 #106(fix-in M1).
- 2026-11-27 작업자: #57 #75 #89를 같은 PR에서 고침. 구현 후 보안 확인: 구현됨 20 / 전체 20, 미룸 없음. 남은 게이트 #30 #31 #32 #33 #34 #35 #36, 후속 #27 #88.
- 2026-11-27 작업자(브랜치 `m4/records-screens`): Task 9 Step 2의 만료 예고 푸시 탭 연결과 Task 10 Step 2의 채팅 메시지 리액션·댓글은 #105 머지 뒤(결정 M4-T9T10-M2의존 A). 두 Step은 체크하지 않음. 기록 대상 UI는 #15. 화면 문구 확인 #110. 후속 #111 #112.
- 2026-11-27 작업자(브랜치 `m4/records-screens`): 구현 후 보안 확인 구현됨 25 / 전체 25, 미룸 없음. 남은 게이트 #30 #31 #32 #34 #35 #36, 미룬 결정 #110 #14 #15 #17, 후속 #27 #88 #106 #111 #112.
- 2026-11-27 작업자: 결정 M4-reel-share-own(A) 답을 받아 Task 10 Step 1을 같은 PR(#113)에서 끝냄. 남은 것은 #105 머지 뒤 두 Step(만료 예고 푸시 연결, 채팅 메시지 리액션·댓글)과 기록 대상 UI(#15).
- 2026-11-27 작업자: #105 머지 뒤로 미뤘던 두 Step을 같은 PR(#113)에서 끝냄 — Task 9 Step 2 만료 예고 푸시 연결(M2 `routeForPush`가 이미 `/my-records?day=`로 보내 내 기록 탭이 처리, 코드 변경 없음), Task 10 Step 2 채팅 메시지 리액션·댓글. 위 '#105 머지 뒤' 줄은 해결됨. 구현 후 보안 확인 다시: 구현됨 25 / 전체 25. 남은 것: 기록 대상 UI(#15), 게이트 #30 #31 #32 #34 #35 #36, 미룬 결정 #110, 후속 #111 #112.
- 2026-11-27 작업자(브랜치 `m4/clip-spike-close`): Task 1은 사람 일만 남음 — 게이트 #30 #31 #145(Step 4 결과 기록). 남은 게이트 #32 #34 #35 #36. 구현 후 보안 확인: 구현됨 26 / 전체 26(인용 줄 번호를 현재 코드로 고침).

## 보안 확인

| 위험 | 대응 전(이 대응이 없으면 생기는 일) | 대응 후 | 구현 | 테스트 | 판정 |
|---|---|---|---|---|---|
| 내 기록 RPC가 남의 기록 모음을 돌려줌 | 같은 그룹 B가 A의 여러 그룹 기록을 조회 | 세 RPC 모두 `r.user_id = auth.uid()`만 보고, user_id를 받는 인자가 없음 | `supabase/migrations/20261123000301_my_records.sql:62`, `:99`, `:137` | `MY-R1: 세 RPC 모두 A의 기록만, 같은 그룹 B의 기록은 없음`, `MY-R1: 다른 user_id를 받는 인자가 없음` | 구현됨 |
| 내 기록 RPC로 남의 `custom_title`이 샘 | 같은 챌린지 B의 내 제목이 A 결과에 붙거나 행이 늘어남 | `cp.user_id = v_uid` 조건으로 left join | `20261123000301_my_records.sql:61`, `:136` | `MY-R2: 같은 챌린지 B의 custom_title은 A 결과에 나오지 않고 행이 늘지 않음` | 구현됨 |
| 새 security definer RPC가 anon에게 열림 | 로그인 없이 publishable 키로 RPC를 직접 호출 | 6개 RPC 모두 `revoke … from public, anon` 후 `grant … to authenticated` | `20261123000301_my_records.sql:72`, `20261123000302_reactions_comments.sql:195` | `MY-R1: anon은 세 RPC를 부를 수 없음`, `SOC-R4: anon은 toggle_reaction·add_comment·delete_comment를 부를 수 없음` | 구현됨 |
| Storage 읽기 범위가 넓어짐 | 나간 그룹에서 남이 올린 영상까지 서명받음 | 본인 객체만 `owner = auth.uid()` 정책을 따로 더함 | `supabase/migrations/20261123000303_records_owner_select.sql:5` | `MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가` | 구현됨 |
| 리액션·댓글이 그룹 밖에서 보이거나 작성됨 | 다른 그룹 사용자가 대상 id(하루 영상·채팅 메시지)로 select하거나 작성 | select는 `is_group_member(group_id)`, 쓰기 RPC는 멤버 확인, `group_id`는 서버가 계산, 채팅 메시지 묶음 조회도 같은 RLS | `20261123000302_reactions_comments.sql:82`, `:166`, `:242`, `src/features/social/queries.ts:109` | `SOC-R4: 다른 그룹 사용자는 reactions·comments select 0행`, `SOC-R4: 다른 그룹 대상에 toggle_reaction·add_comment는 not_member` | 구현됨 |
| 다른 사람 명의로 작성 | 테이블에 직접 insert해 `user_id`를 남의 것으로 넣음 | select 정책만 있고 RPC가 `auth.uid()`로 저장 | `20261123000302_reactions_comments.sql:80`, `:154`, `:211` | `SOC-R4: 직접 insert는 RLS로 거부`, `SOC-R2: update 0행(정책 없음)` | 구현됨 |
| 새 테이블 RLS 누락 | RLS가 꺼진 테이블의 모든 행이 읽힘 | 같은 마이그레이션에서 RLS on, 전체 테이블 점검 테스트 | `20261123000302_reactions_comments.sql:36`, `:70` | `RLS: public 스키마 모든 테이블이 RLS on이고 정책 1개 이상` | 구현됨 |
| `add_comment` id 재사용으로 남의 댓글 수정 | B가 A의 댓글 id로 내용을 바꿈 | 같은 id면 작성자·대상이 모두 같을 때만 기존 id, 갱신 없음 | `20261123000302_reactions_comments.sql:228` | `SOC-R2: 남의 댓글 id로 add_comment하면 그 댓글은 바뀌지 않음` | 구현됨 |
| `delete_comment` 작성자 확인이 null에서 뚫림 | 작성자가 없는(`user_id` null) 댓글을 아무 멤버나 지움 | `is distinct from`으로 비교 | `20261123000302_reactions_comments.sql:287` | `SOC-R2: 작성자가 없는(user_id null) 댓글 delete_comment는 not_author` | 구현됨 |
| 하루 영상 대상 위조 | 기록 없는 날이나 다른 그룹 챌린지를 대상으로 지정 | 기록 존재와 컬럼 조합을 검사하고 `invalid_target` | `20261123000302_reactions_comments.sql:110` | `SOC-R1: 기록 없는 날의 day_reel 대상은 invalid_target`, `SOC-R1: target_type과 맞지 않는 컬럼 조합은 invalid_target` | 구현됨 |
| 나간 멤버가 계속 작성 | 나간 사람이 대상 id로 계속 작성 | RPC가 현재 멤버인지 확인 | `20261123000302_reactions_comments.sql:166`, `:242` | `SOC-R4: 나간 멤버는 새로 남길 수 없고 남긴 것은 남음` | 구현됨 |
| 서명 URL이 로그·Sentry에 남음 | 내려받기 오류에 섞인 URL이 Sentry로 감 | URL 쿼리와 Storage 객체 경로를 지움, 이번 브랜치에 `console`·`Sentry` 호출 추가 없음 | `src/lib/sentry/scrub.ts:37` | `QUALITY: 서명 URL 쿼리 제거`, `SEC: Storage URL의 객체 경로(영상 경로)를 지운다` | 구현됨 |
| 영상 임시 파일이 기기에 남음 | 취소·실패·강제 종료 뒤 캐시에 영상이 남음 | 끝나면 `tempDir` 삭제, 앱 시작 때 `merge/` 전체 삭제 | `src/features/reel/merge/runner.ts:105`, `src/features/reel/merge/temp.ts:10`, `src/features/reel/merge/runner-instance.ts:35`, `app/_layout.tsx:100` | `REEL-R13: done·failed·canceled·dismiss 모두 tempDir 삭제`, `REEL-R12: 앱 시작 정리는 merge 폴더 전체를 지움`, `MY-R6: 취소 후 늦게 끝난 내려받기는 상태를 바꾸지 않음` | 구현됨 |
| 파일 이름으로 경로 조작 | 제목에 `/`·`\`를 넣어 출력 폴더 밖에 씀 | 쓸 수 없는 문자와 제어 문자를 `_`로 | `src/features/reel/merge/file-name.ts:8` | `REEL-R6: 파일 이름에 쓸 수 없는 문자와 제어 문자는 _` | 구현됨 |
| 푸시 data 조작 | 형식이 틀린 `dayKey`로 이상한 경로를 엶 | zod로 `media_expiring`과 날짜 형식만 받음 | `src/features/my-records/entry.ts:24` | `MY-R8: 잘못된 푸시 data는 null` | 구현됨 |
| 갤러리 업로드 경로가 생김 | 저장 권한 요청이 갤러리 읽기까지 열어 줌 | 쓰기 전용 요청, Android 읽기 권한 막음 | `src/features/reel/merge/native-deps.ts:141`, `app.config.ts:50`, `app.config.ts:88` | `REEL-R6: 저장 권한은 쓰기 전용(writeOnly)으로 요청` | 구현됨 |
| 로그아웃 뒤 남의 합친 영상이 다음 사용자에게 남음 | 함께 쓰는 폰에서 B에게 A의 mp4와 [저장][공유]가 남음 | 실행기 `reset()`이 작업을 끝내고 임시 폴더를 지우며 상태를 비움, 로그아웃 정리에 연결 | `src/features/reel/merge/runner.ts:284`, `app/(modals)/settings.tsx:38` | `AUTH-R9: 로그아웃 정리는 진행 중·ready 합치기를 끝내고 임시 폴더를 지움` | 구현됨 |
| 같은 폰의 다른 사용자 대기 기록이 내 기록에 섞임 | A의 대기열 기록이 B의 내 기록에 올리는 중으로 보임 | `job.userId === userId`인 작업만 넣음 | `src/features/my-records/pending.ts:20` | `MY-R7: 다른 사용자의 대기열 작업은 올리는 중에 넣지 않음` | 구현됨 |
| 기기에 저장한 촬영 문맥이 다음 사용자에게 남음 | B 화면에 A의 챌린지와 `custom_title`이 보임 | 저장 키에 사용자 id, 로그아웃 때 삭제와 세대 번호(`epoch`) | `src/features/records/context-cache.ts:56`, `:76`, `app/(modals)/settings.tsx:41`, `app/_layout.tsx:193` | `REC-R6: 로그아웃하면 기기에 저장한 촬영 문맥을 지움` | 구현됨 |
| 남의 영상 서명 | 나간 그룹·다른 그룹의 남이 올린 클립 경로로 서명을 받음(남의 하루 영상 [저장][공유]로 이 경로가 실제로 쓰임, 결정 M4-reel-share-own A) | 경로는 서버 RPC 결과에서만(내 것 `my_day_clips`, 남의 것 `day_reel`, 비멤버 0행), 화면의 `userId`를 바꿔도 `day_reel`이 거름 | `src/features/reel/merge/native-deps.ts:78`, `:89`, `supabase/migrations/20261123000303_records_owner_select.sql:5` | `MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가`, `REEL-R2: 비멤버 0행`, `REEL-R5: 다른 사람의 하루 영상은 day_reel로 받고 만료된 클립은 videoPath null` | 구현됨 |
| 목록 썸네일 서명으로 남의 영상이 읽힘 | 서명할 `thumb_path`를 바꿔 남의 썸네일 서명을 받음 | 서명 대상은 `my_records_page`·`my_day_clips` 결과의 `thumb_path`뿐 | `src/features/my-records/queries.ts:29`, `:59`, `:67` | `MY-R1: 세 RPC 모두 A의 기록만, 같은 그룹 B의 기록은 없음`, `MY-R5: 나간 그룹의 내 영상은 storage select 가능, 남의 영상은 불가` | 구현됨 |
| 나간 그룹 하루 영상 화면에서 남의 영상이나 리액션·댓글이 열림 | `reel/[userId]`의 `userId`를 바꾸거나 RPC를 직접 불러 계속 작성 | 화면 주인이 나일 때만 `my_day_clips`, 남이면 `day_reel`(비멤버 0행), 작성 RPC는 현재 멤버 확인, 칸은 현재 멤버일 때만 | `src/features/reel/queries.ts:33`, `:39`, `src/features/reel/my-day-reel.ts:31`, `src/features/social/SocialSection.tsx:27` | `REEL-R2: 비멤버 0행`, `SOC-R4: 나간 멤버는 새로 남길 수 없고 남긴 것은 남음` | 구현됨 |
| 화면 메뉴를 거치지 않고 남의 댓글을 지움 | 남의 댓글 id로 `delete_comment`를 직접 부름(하루 영상·채팅 메시지 댓글 시트 공통) | 서버가 작성자를 `is distinct from`으로 비교 | `20261123000302_reactions_comments.sql:287`, `src/features/social/queries.ts:82` | `SOC-R2: 남의 댓글 delete_comment는 not_author`, `SOC-R2: 작성자가 없는(user_id null) 댓글 delete_comment는 not_author` | 구현됨 |
| 지운 댓글·다른 그룹 리액션이 화면 조회로 보임 | 테이블을 직접 select해 지운 댓글이나 다른 그룹 행을 받음 | RLS `is_group_member(group_id)`와 `deleted_at is null`, 앱 조회(대상별·메시지 묶음)도 `deleted_at` null만 | `20261123000302_reactions_comments.sql:82`, `:87`, `src/features/social/queries.ts:49`, `:110` | `SOC-R4: 다른 그룹 사용자는 reactions·comments select 0행`, `SOC-R2: 내 댓글 삭제 후 select에서 빠짐` | 구현됨 |
| 로그아웃 뒤 전역 합치기 바에 이전 사용자 작업이 남음 | B 화면 전역 바에 A의 [저장][공유]가 남음 | 로그아웃 때 `resetMergeJobs()`, 로그아웃 버튼 없이 세션이 바뀔 때 `resetMergeJobsSafely()`, 화면(하루 영상 [저장][공유] 포함)은 `getMergeRunner()` 하나만 씀 | `src/features/reel/merge/runner-instance.ts:26`, `:44`, `app/_layout.tsx:191`, `app/challenge/[id]/reel/[userId]/[day].tsx:82` | `AUTH-R9: 로그아웃 정리는 앱 전체 실행기의 ready 작업과 임시 폴더를 지움`, `AUTH-R9: 로그아웃 버튼 없이 사용자가 바뀌어도 합치기 작업과 임시 폴더를 지움` | 구현됨 |
| 스파이크용 임시 화면이 갤러리 영상을 합치기 경로에 넣음(core-beliefs 3) | 임시 화면이 커밋되면 카메라 밖 영상이 합치기에 들어오는 경로가 남음 | 이 브랜치에 임시 화면·갤러리 선택 코드가 없음. 커밋되면 risk-scan `app-gallery-picker`가 앱 코드에서 `expo-image-picker`·`launchImageLibraryAsync`를 잡음 | `scripts/harness/risk-scan.mjs:36`, `:126` | `flags gallery picker outside chat photo` | 구현됨 |

## HUMAN-GATE 상태

| ID | 단계 | 상태 | blocks | 산출물 | 이슈 |
|---|---|---|---|---|---|
| M4-T1-S2 | M4 | 남음 | M4-T8 | 개발 빌드에서 클립 2개 합치기 | #30 |
| M4-T1-S3 | M4 | 남음 | M4-T8 | iOS·Android 결과 mp4 확인(재생·720×1280·방향·시간) | #31 |
| M4-T1-S4 | M4 | 남음 | M4-T8 | Step 2·3 기기 결과(시간·무음 처리·Media3 버전·문제)를 알게 된 것에 기록 | #145 |
| M4-T8-S2 | M4 | 남음 | M4-T11 | 클립 30개 합치기·취소 기기 E2E | #32 |
| M4-T9-S1 | M4 | 완료 | M4-T9 | 호스팅 DB에 301·302·303 적용, 타입 재생성 | #33 |
| M4-T9-S3 | M4 | 남음 | M4-T11 | 내 기록 화면 기기 E2E | #34 |
| M4-T10-S3 | M4 | 남음 | M4-T11 | 하루 영상 저장·공유, 리액션·댓글 기기 E2E | #35 |
| M4-T11 | M4 | 남음 | M5 | 실기기 2대 M4 완료 판정 | #36 |
