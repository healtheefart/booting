# 10. 내 기록 — 설계
> 상태: 초안 · 관련 문서: [요구사항](requirements.md) · [ARCHITECTURE](../../../ARCHITECTURE.md) · [06-reel 설계](../06-reel/design.md)

## 화면
| 경로 | 내용 | 깊이 | 수락 기준 |
|---|---|---|---|
| `app/(tabs)/my-records` | 하단 탭. 목록/캘린더 전환 | 1 | MY-R1~R3, R7 |
| `app/my-records/[day]` | 날짜 상세: 챌린지별 기록, 하루 영상 보기, "이날 영상 합치기" | 2 | MY-R4, R5 |
| `app/challenge/[id]/reel/[userId]/[day]` | 하루 영상(06-reel 화면) | 3 | MY-R4 |
| (전역) 합치기 진행 바 | 화면 위쪽 작은 바: 진행률, 취소 | 없음 | MY-R6 |
| (전역) 저장/공유 시트 | 합치기가 끝나면 여는 시트 | 없음(모달) | MY-R6 |

- 기능 모듈은 `src/features/my-records/`에 둔다.
- 캘린더는 월 그리드를 직접 만들거나 가벼운 캘린더 라이브러리를 쓴다(M1에서 결정). 칸마다 아이콘을 최대 3개 보여 주고 나머지는 "+N"으로 표시한다. 큰 글씨 모드에서도 칸이 깨지지 않게 아이콘 크기를 고정한다.
- 제목은 04-challenges의 `displayTitle(challenge, myParticipant)`로 표시한다(내 화면이므로 `custom_title ?? title`).
- 대기열의 "올리는 중" 항목은 서버 결과와 로컬 `upload-queue` 상태를 화면에서 합쳐 보여 준다(MY-R7).

## 데이터
새 테이블은 없다. `records`, `challenges`, `challenge_participants`, `groups`를 읽는다.

**RPC** (마이그레이션 `20261123000301_my_records.sql`. 모두 `security definer`, `set search_path = ''`, 첫 줄에서 `auth.uid()`가 null이면 `not_authenticated`, 함수 안에서 `r.user_id = auth.uid()`로만 거른다. 다른 user_id를 받는 인자는 두지 않는다. `public`·`anon` 실행 권한을 회수하고 `authenticated`만 부른다. 내 제목은 `challenge_participants`를 `cp.user_id = auth.uid()` 조건으로 left join해서 붙인다(참여 취소했으면 null, 행이 늘지 않음). MY-R1)
- `my_records_page(p_cursor_captured_at timestamptz, p_cursor_id uuid, p_limit int) returns table(record_id uuid, challenge_id uuid, group_id uuid, group_name text, title text, custom_title text, icon text, captured_at timestamptz, day_key date, values jsonb, fields jsonb, thumb_path text)`: 내 기록 최신순 목록. `(captured_at, id) desc`로 정렬하고, 커서(앞 페이지 마지막 행의 `captured_at`, `record_id`)보다 앞선 행만 돌려준다. 첫 페이지는 커서 null. `p_limit`은 1~50으로 자른다. `fields`는 `[{key, label, kind, unit, sort_order}]`(`sort_order` 순)(MY-R2)
- `my_records_by_month(p_month date) returns table(day_key date, challenge_id uuid, icon text, record_count int)`: `p_month`가 속한 달(첫날~마지막 날)의 day_key에 대해 `(day_key, challenge_id)`마다 한 행. `day_key asc`, 같은 날은 그날 첫 `captured_at asc`. 앱이 날짜별로 묶어 캘린더 칸에 그린다(MY-R3)
- `my_day_clips(p_day date) returns table(record_id uuid, challenge_id uuid, group_id uuid, group_name text, title text, custom_title text, icon text, captured_at timestamptz, values jsonb, fields jsonb, video_path text, thumb_path text, duration_ms int, video_expired boolean)`: 그날 내 기록을 모든 챌린지에 걸쳐 `captured_at asc`로 돌려준다. 보관 기간이 지난 기록은 `video_path = null`, `video_expired = true`(MY-R4, R5)
- 그룹을 나간 뒤에도 내 기록은 남으므로(02-groups 결정) RPC는 현재 멤버십과 상관없이 본인 기록을 돌려준다. 서명 URL은 앱이 Storage `records` 버킷에서 바로 받는다. select 정책은 같은 그룹 현재 멤버이거나 본인이 올린 객체(`owner = auth.uid()`, 정책 `records_objects_select_own`, 마이그레이션 `20261123000303_records_owner_select.sql`)일 때 읽게 하므로, 나간 그룹의 내 클립도 서명받는다. 남이 올린 객체는 그대로 현재 멤버만 읽는다. Edge Function은 쓰지 않는다([ADR-0021](../../design-docs/decisions/ADR-0021-own-clips-storage-select.md), MY-R5).

**보안**: 다른 사람의 모음 조회 RPC는 만들지 않는다([SECURITY.md](../../SECURITY.md)).

## 흐름
1. 탭을 열면 캘린더로 이번 달 `my_records_by_month`를 조회한다. 달을 넘기면 그 달을 조회하고 앞뒤 달을 미리 불러온다.
2. 날짜를 누르면 `my_day_clips(day)`를 조회해서 챌린지별로 묶어 보여 준다.
3. "하루 영상 보기"는 `app/challenge/[id]/reel/[userId]/[day]`(06-reel)로 이동한다.
4. "이날 영상 합치기":
   1. `my_day_clips`에서 `video_path`가 있는 클립만 고른다.
   2. 서명 URL을 받아 캐시 폴더에 내려받는다.
   3. `clip-merger.merge(uris, {width:720, height:1280})`를 부른다(06-reel과 같은 모듈).
   4. 진행률은 전역 Zustand 스토어 `mergeJob`에 두어 어느 화면에서든 진행 바로 보이게 한다.
   5. 끝나면 저장(`expo-media-library`) 또는 공유(`expo-sharing`) 시트를 연다.
   6. 끝나면 임시 파일을 지운다. 파일 이름은 `booting_<YYYY-MM-DD>.mp4`.
5. 기록이 INSERT되거나 삭제되면 `my-records` 쿼리를 무효화한다(05-records 흐름 7).

## 엣지 케이스
- 하루 기록이 많음: 그룹 10개 × 챌린지 여러 개 × 하루 30개도 가능하다. 길이 제한은 없고, 진행률과 취소로 대응한다. 내려받기는 동시 4개로 제한한다.
- 합치는 중 같은 날짜를 다시 누름 → 진행 중인 작업을 보여 주고 새로 시작하지 않는다. 동시에 하나만 돌린다.
- 클립마다 방향과 해상도가 다름(전면/후면) → clip-merger가 720×1280으로 맞춘다(06-reel 설계).
- 기록이 없는 날 → 표시가 없고 눌러도 반응이 없다.
- 탈퇴하거나 그룹이 삭제됨 → 기록이 지워졌으므로 보이지 않는다.
- 챌린지 아이콘이 나중에 바뀜 → 캘린더는 현재 아이콘을 보여 준다.

## 테스트
| 대상 | 방법 | 수락 기준 |
|---|---|---|
| RPC 3개가 본인 기록만 돌려줌, 다른 사용자 기록 미포함 | pgTAP (`test:db`) | MY-R1 |
| `my_records_page` 커서 페이지네이션, 정렬 | pgTAP | MY-R2 |
| `my_records_by_month` 날짜별 챌린지 수, day_key 경계(3:59/4:01) | pgTAP | MY-R3 |
| 캘린더 칸 표시(아이콘/점, +N), 대기열 항목 합치기 | Jest | MY-R3, R7 |
| `my_day_clips` 시간순, 만료 클립 null | pgTAP | MY-R4, R5 |
| 날짜 전체 합치기, 진행률·취소·화면 이동 후 계속, 저장·공유 | 기기 E2E(iOS, Android) | MY-R5, R6 |
