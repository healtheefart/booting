# 10. 내 기록 — 설계
> 상태: 초안 · 관련 문서: [요구사항](requirements.md) · [작업](tasks.md) · [ARCHITECTURE](../../../ARCHITECTURE.md) · [06-reel 설계](../06-reel/design.md)

## 화면
| 경로 | 내용 | 수락 기준 |
|---|---|---|
| `app/(tabs)/my-records` | 하단 탭. 목록/캘린더 전환 | MY-R1~R3, R7 |
| `app/my-records/[day]` | 날짜 상세: 챌린지별 기록, 하루 영상 보기, "이날 영상 합치기" | MY-R4, R5 |
| (전역) 합치기 진행 바 | 화면 위쪽 작은 바: 진행률, 취소. 끝나면 저장/공유 시트 | MY-R6 |

- 기능 모듈은 `src/features/my-records/`에 둔다.
- 캘린더는 월 그리드를 직접 만들거나 가벼운 캘린더 라이브러리를 쓴다(1주차에 결정). 칸마다 아이콘을 최대 3개 보여 주고 나머지는 "+N"으로 표시한다. 큰 글씨 모드에서도 칸이 깨지지 않게 아이콘 크기를 고정한다.
- 제목은 04-challenges의 `displayTitle(challenge, myParticipant)`로 표시한다(내 화면이므로 `custom_title ?? title`).
- 대기열의 "올리는 중" 항목은 서버 결과와 로컬 `upload-queue` 상태를 화면에서 합쳐 보여 준다(MY-R7).

## 데이터
새 테이블은 없다. `records`, `challenges`, `challenge_participants`, `groups`를 읽는다.

**RPC** (모두 `security definer`, `search_path` 고정, 함수 안에서 `user_id = auth.uid()`로만 거른다. 다른 user_id를 받는 인자는 두지 않는다. MY-R1)
- `my_records_page(cursor timestamptz, limit int)`: 내 기록 최신순 목록. 기록 id, challenge_id, 기본 제목, 내 제목, 아이콘, 그룹 이름, captured_at, day_key, values 요약, thumb_path(MY-R2)
- `my_records_by_month(month date)`: `[{day_key, challenges: [{challenge_id, icon, count}]}]`. 그 달의 날짜별 챌린지 목록(MY-R3)
- `my_day_clips(day date)`: 그날 내 기록을 `captured_at` 순서로 돌려준다. 챌린지 정보와 video_path가 함께 오고, 보관 기간이 지난 기록은 `video_path = null`(MY-R4, R5)
- 그룹을 나간 뒤에도 내 기록은 남으므로(02-groups 결정) RPC는 현재 멤버십과 상관없이 본인 기록을 돌려준다. 서명 URL 발급은 Storage 정책상 그룹 멤버여야 하므로, 나간 그룹의 클립은 서명 URL을 Edge Function `sign-my-clips`가 본인 확인 후 발급한다.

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
