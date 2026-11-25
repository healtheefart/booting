# 11. 챌린지 탭 — 설계
> 상태: 초안(M1 Task 9) · 관련 문서: [요구사항](requirements.md) · [재시작 설계 6장](../../superpowers/specs/2026-11-23-booting-design.md) · [ARCHITECTURE](../../../ARCHITECTURE.md)

## 화면
| 경로 | 내용 | 깊이 | 수락 기준 |
|---|---|---|---|
| `app/(tabs)/index.tsx` | 하단 첫 탭 "챌린지". 필터 칩 4개, 카드 목록, 빈 상태 | 1 (탭) | CTAB-R1, R2, R6, R7, R10 |
| `src/features/challenge-tab/ChallengeCard.tsx` | 카드: 아이콘, 내 제목(없으면 기본 제목), 그룹 이름(작게), 진행률, 오늘 상태, 시작일, [기록하기], "올리는 중" | - | CTAB-R3, R4, R8 |
| `app/challenge/[id]/index.tsx` | 카드를 누르면 여는 챌린지 상세 | 2 (상세) | CTAB-R5 |
| `app/(modals)/record/[challengeId].tsx` | [기록하기]로 여는 촬영 모달(촬영 → 미리보기 → 입력 폼) | 모달 | CTAB-R4 |

- 깊이: 탭(1) → 상세(2). 하루 영상은 상세 → `app/challenge/[id]/reel/[userId]/[day].tsx`(3). 기록은 모달이라 깊이에 세지 않는다(core-beliefs 16).
- 매일 하는 행동: 앱을 열면 챌린지 탭이 첫 화면이고, 카드의 [기록하기] 1번으로 촬영 모달이 열린다(2번 이내).
- 새 챌린지 만들기 버튼은 두지 않는다. 만들기는 그룹 안에서만 한다(CTAB-R9). 빈 상태에서는 그룹 탭으로 가는 버튼만 둔다(CTAB-R7).

## 데이터
**RPC `my_challenge_cards()`** (마이그레이션 `20261123000006_challenge_tab.sql`, security invoker)

| 컬럼 | 뜻 |
|---|---|
| `challenge_id`, `group_id`, `group_name` | 챌린지와 그룹(카드 안 그룹 이름) |
| `type`, `title`, `custom_title`, `icon` | 타입, 기본 제목, **내** 제목(본인 행만 읽힘, CHL-R13), 아이콘 |
| `start_date`, `end_date`, `goal_value`, `budget_amount`, `record_limit` | 기간·목표·기록 제한 |
| `days`, `streak`, `rate`, `spent`, `remaining`, `total` | 내 진행률. `challenge_progress`와 같은 내부 함수 `progress_row(challenge_id, user_id)`로 계산(CHL-R7~R9) |
| `today_count` | 오늘(`current_day_key()`) 내 기록 수 |
| `today_amount` | 오늘 집계 항목 합계. 예산형은 오늘 쓴 금액, 누적형은 오늘 쌓은 값, 인증형은 null |
| `today_records` | `[{id, captured_at, day_key}]`(`id`는 대기열 기록과 겹칠 때 한 번만 세는 용도), 촬영 시각 오름차순. 오늘 기록과 **최근 24시간 기록**을 함께 준다. `nextRecordAt`이 `day_key`로 오늘 것만 세므로 per_day에는 영향이 없고, interval 제한이 새벽 4시를 넘을 때(03:00 기록, 3시간 간격) 다음 기록 시각을 맞게 계산한다 |
| `unit` | 집계 항목 단위(예: `km`). 집계 항목이나 단위가 없으면 null. 누적형 진행률을 상세와 같이 "30 / 100 km"로 쓴다(마이그레이션 `20261123000009_challenge_cards_unit.sql`, #59) |

- 고르는 조건: 내가 현재 참여자(`challenge_participants.user_id = auth.uid()`) 그리고 그 그룹의 현재 멤버(`is_group_member`) 그리고 `end_date >= current_day_key()`. 시작 전 챌린지도 포함한다(CTAB-R2). 나간 그룹의 챌린지는 빠진다.
- RLS는 기존 규칙을 그대로 따른다(security invoker). 다른 사람의 카드나 `custom_title`은 나오지 않는다.
- 정렬은 DB에서 하지 않는다(`end_date` 순으로만 돌려줌). 묶음 정렬은 앱 순수 함수가 한다(아래).

## 앱 로직(`src/features/challenge-tab`, Task 13)
| 함수 | 파일 | 역할 | 수락 기준 |
|---|---|---|---|
| `sortCards(rows, today)` | `sort.ts` | 묶음 1(오늘 미기록 인증·누적) → 2(오늘 기록한 인증·누적, 예산형) → 3(시작 전), 묶음 안 `end_date` 오름차순 | CTAB-R6 |
| `filterCards(rows, type)`, `emptyMessage(type)` | `sort.ts`, `strings.ts` | 형식 칩 필터와 빈 문구. 마지막 칩은 기억하지 않음 | CTAB-R7, R10 |
| `recordButtonState(row, now, queued)` | `card-state.ts` | 시작 전 "11/25부터 기록할 수 있어요", 제한 중 "다음 기록은 오늘 오후 3시부터", 다음 시각이 KST 달력으로 내일이면 "다음 기록은 내일 오전 4시부터"(`nextRecordAt`, 시각 표기는 상세·촬영과 같은 `formatWhen`(`src/lib/day-key`), #59). `queued`(업로드 대기열 작업)의 같은 챌린지 기록도 제한에 넣는다(`withQueuedRecords`, ADR-0009) | CTAB-R4, REC-R7 |
| `todayLabel(row)`, `startLabel(row)` | `card-state.ts` | 인증·누적 "오늘 2번 기록"/"오늘 아직 안 함", 예산 "오늘 ₩4,500", 시작 전 "11/25 시작" | CTAB-R3 |

- 행 타입 `ChallengeCardRow`는 `src/features/challenge-tab/types.ts`에 둔다. `database.types.ts`가 생기면(Task 14) 그 타입과 맞춘다.
- "올리는 중"은 서버 데이터가 아니라 업로드 대기열(`src/lib/upload-queue`)의 `jobs()`에서 `challengeId`가 같은 작업이 있는지로 표시한다(CTAB-R8).

## 쿼리 키와 무효화
- 쿼리 키: `['challenge-tab', 'cards']`(`src/features/challenge-tab/queryKeys.ts`, Task 17).
- 무효화:
  - 기록 INSERT 성공(업로드 대기열 작업 완료) → 카드(오늘 수·진행률·다음 기록 시각)
  - 참여·참여 취소(`join_challenge`, `leave_challenge`), 내 제목 바꾸기(`set_custom_title`), 챌린지 만들기(`create_challenge`)
  - 그룹 나가기·초대 수락(`leave_group`, `accept_invite`)
  - 앱이 앞으로 올 때(AppState `active`) 다시 불러온다. 새벽 4시가 지나 오늘이 바뀐 것도 이때 반영된다. 폴링은 하지 않는다(core-beliefs 10).

## 엣지 케이스
- 03:59에 찍고 04:10에 올라간 기록은 전날 `day_key`라 오늘 수에 들어가지 않는다(REC-R13).
- 종료일 다음 날 04:00(KST)부터 카드가 빠진다. 그 전에는 종료일 당일 카드로 남는다.
- 시작 전 챌린지는 묶음 3에 두고 [기록하기]를 비활성으로 둔다. DB도 `challenge_not_active`로 거부한다.
- 참여를 취소하면 카드가 빠진다. 남긴 기록은 그대로다(CHL-R16).
- 예산형은 오늘 기록 여부로 묶음을 올리지 않고 "오늘 아직 안 함"을 쓰지 않는다(CTAB-R3, R6).

## 테스트
| 대상 | 방법 | 수락 기준 |
|---|---|---|
| `my_challenge_cards` 범위(여러 그룹, 미참여 제외, 시작 전 포함, 종료 다음 날 제외, 나간 그룹 제외) | test:db `supabase/tests/challenge-tab.test.ts` | CTAB-R2, GRP-R3 |
| `custom_title` 본인 것만, 예산형 `today_amount`, 인증형 `today_count`, interval이 4시를 넘는 `today_records` | test:db | CTAB-R3, R4 |
| 정렬·필터·빈 문구·버튼 상태·오늘 문구 | Jest | CTAB-R3, R4, R6, R7, R10 |
| 탭 위치, 카드 누르기, 기록 모달, 올리는 중 | 기기 E2E | CTAB-R1, R4, R5, R8 |
