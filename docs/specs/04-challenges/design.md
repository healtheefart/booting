# 04. 챌린지 — 설계
> 상태: 초안 · 관련 문서: [요구사항](requirements.md) · [ARCHITECTURE](../../../ARCHITECTURE.md)

## 화면
| 경로 | 내용 | 깊이 | 수락 기준 |
|---|---|---|---|
| `app/group/[id]/index.tsx` | 그룹 홈의 챌린지 목록, 내 진행률 요약, "새 챌린지" 버튼 | 2 목록(그룹 탭 → 그룹 홈) | CHL-R10 |
| `app/(modals)/challenge-new/[groupId].tsx` | 생성 마법사: ① 타입 ② 제목·기간·목표 ③ 입력 항목 빌더 ④ 기록 제한 ⑤ 확인 | 모달 | CHL-R1~R5 |
| `app/challenge/[id]/index.tsx` | 챌린지 상세: 설명, 참여자별 진행률, 참여하기/참여 취소(종료 후 숨김), 기록하기 버튼(종료 후 숨김), 내 제목 정하기, 멤버별 "오늘" 카드에서 하루 영상 | 2 상세(챌린지 탭 → 상세), 그룹 탭에서는 3 | CHL-R6~R9, R13, R16, R17 |
| `app/(modals)/challenge-edit/[id].tsx`(M5) | 수정: 제목, 종료일(기간), 목표값·예산, 랭킹 토글, 삭제(두 번 확인). 챌린지 상세(`app/challenge/[id]/index.tsx`)의 "챌린지 고치기" 버튼으로 열고, 만든 사람·owner에게만 보임(`can_manage_challenge`) | 모달(별도 경로 `/challenge-edit/[id]`, 상세 위에 뜸) | CHL-R11, R12, R15 |

- 깊이는 탭 → 목록 → 상세 최대 3단계로 세고, 어느 탭에서든 가장 짧은 경로로 센다(core-beliefs 16). 만들기·수정은 끝나면 돌아오는 모달이라 세지 않는다.

- 생성 마법사 ②단계에 아이콘 선택(선택 사항)과 "랭킹 보기" 토글(기본 꺼짐)을 둔다(CHL-R14, R15).
- 제목 표시는 공용 함수 `displayTitle(challenge, myParticipant)` 하나로 한다. 내 화면에서는 `custom_title ?? title`, 그룹·타인 화면과 활동 소식에서는 `title`(CHL-R13).

- 입력 항목 빌더는 `src/features/challenges/form-builder/`에 둔다. 항목 추가, 형식 선택, 필수 토글, 드래그 또는 위/아래 버튼으로 순서 변경을 지원한다. 전 연령 대상이라 위/아래 버튼을 기본으로 한다.
- 생성 폼 검증은 react-hook-form과 zod로 한다. 같은 규칙을 DB 제약으로도 막는다(앱 검증만 믿지 않는다).

## 데이터
**`challenges`**
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | uuid pk | |
| group_id | uuid fk → groups | |
| created_by | uuid fk → profiles | |
| type | text check in (`proof`, `budget`, `accumulate`) | |
| title | text not null | |
| start_date, end_date | date | check `end_date >= start_date` |
| goal_value | numeric null | proof, accumulate에서 필수 |
| budget_amount | numeric null | budget에서 필수 |
| metric_field_id | uuid null fk → challenge_fields | budget, accumulate에서 필수, kind = number |
| record_limit | jsonb | `{mode: none\|per_day\|interval, value}`. per_day 1~30, interval 1~24 |
| icon | text null | 이모지 문자 자체. `check (char_length(icon) <= 16)`. 이모지 1개·허용 목록 검사는 앱에서(CHL-R14) |
| ranking_enabled | boolean not null default false | 09-ranking에서 사용 |
| created_at, updated_at | timestamptz | |

**`challenge_fields`**: id, challenge_id, key, label(1~20자), kind(`number`/`text`/`select`/`boolean`), unit, options jsonb(1~10개), required, sort_order. `unique(challenge_id, key)`. 챌린지당 최대 5개(트리거 검사).

**`challenge_participants`**: challenge_id, user_id, joined_at, custom_title text null(1~20자). pk(challenge_id, user_id). 참여 취소는 행 삭제이고(끝난 챌린지는 `leave_challenge`가 `challenge_ended`로 거부, CHL-R17), 기록은 `records`에 그대로 남는다.

**제약과 트리거**
- 타입별 필수 값은 check 제약으로 막는다(CHL-R2).
- `metric_field_id`는 챌린지와 입력 항목을 만든 뒤에 지정해야 한다(순환 참조). 그래서 생성은 RPC `create_challenge(payload jsonb)` 하나로 트랜잭션 처리한다. 순서는 챌린지 INSERT → 항목 INSERT → metric 지정 → 만든 사람 참여 등록이다. metric이 숫자 필수 항목인지는 RPC 안에서 검사한다(CHL-R1, R3, R4).
- `record_limit` 형식은 check 제약으로 검사한다. 하루 30개 상한은 `records` 트리거에서 검사한다([05-records](../05-records/design.md) 참고, CHL-R5).

- 시작 후 수정은 RPC `update_challenge(id, patch jsonb)`로만 한다. 허용 키는 `title`, `end_date`, `goal_value`, `budget_amount`, `ranking_enabled`뿐이고, 나머지 키가 있으면 거부한다. `challenge_fields`에는 update·delete 정책과 권한이 없어서(시작 전후 모두) 앱에서 바꿀 수 없고 RLS가 0행으로 막는다(CHL-R11). 삭제 RPC의 cascade만 지울 수 있다. 권한 확인용 `can_manage_challenge(id)`(현재 멤버이고 만든 사람 또는 owner)는 authenticated가 부를 수 있고 자기 권한만 알려 준다.
- 삭제 RPC `delete_challenge(id)`는 기록의 Storage 파일 경로를 모아 삭제 대기열(`storage_deletions`)에 넣고 행을 cascade로 지운다. 실제 파일 삭제는 Edge Function이 처리한다(CHL-R12).
- 금액 0 이상, 텍스트 100자 검사는 `records` values 검증 트리거에서 한다(CHL-R18, [05-records](../05-records/design.md)).
- 종료 후 기록 거부는 `records` 트리거에서 `current_day_key() > end_date`를 검사한다(CHL-R17).

**RLS**
- 모든 테이블에 "같은 그룹 멤버만 select" 정책을 둔다. 멤버 여부는 `is_group_member(group_id)` 함수(`security definer`, `search_path` 고정)로 확인한다.
- insert는 RPC로만 한다. 참여는 본인 user_id로만 insert/delete할 수 있다(CHL-R1, R6, R10, R16).
- update/delete는 `created_by = auth.uid()` 또는 그룹 owner만 할 수 있다(CHL-R11, R12).
- `custom_title`은 본인만 읽는다. 다른 참여자에게 참여자 목록을 줄 때는 `custom_title`을 뺀 view `challenge_participants_public`을 쓴다(CHL-R13).
- 푸시 문구를 만들 때는 Edge Function이 받는 사람의 `custom_title ?? title`을 서버에서 조회한다(CHL-R13).

**`challenge_progress(challenge_id)`**: view 또는 RPC. 참여자별로 다음 값을 돌려준다.
- proof: `days = count(distinct day_key)`, `rate = days / goal_value`, `streak`(어제 또는 오늘까지 이어진 연속 day_key 수)
- budget: `spent = sum((values->>metric_key)::numeric)`, `remaining = budget_amount - spent`
- accumulate: `total = sum(...)`, `rate = total / goal_value`
- "오늘"은 새벽 4시 KST 기준 `day_key`로 계산한다(`src/lib/day-key`, DB 함수 `current_day_key()`와 같은 규칙).

## 흐름
1. 그룹 챌린지 목록에서 "새 챌린지"를 누르고 마법사 5단계를 진행한다.
2. 저장하면 `create_challenge` RPC를 호출한다. 성공하면 상세 화면으로 이동하고, 채팅에 system 메시지("OO님이 '헬스 30일' 챌린지를 만들었어요")를 남긴다.
3. 다른 멤버가 상세 화면에서 "참여하기"를 누른다.
4. 상세 화면의 진행률은 TanStack Query로 `challenge_progress`를 조회한다. 기록이 INSERT되면 캐시를 무효화한다.

## 엣지 케이스
- 예산형인데 숫자 항목이 하나도 없음 → 마법사 ③단계에서 다음으로 넘어가지 못하게 하고 숫자 항목 추가를 안내한다.
- 집계 항목으로 지정한 항목을 삭제하려 함 → 막거나 지정을 해제한 뒤에만 삭제할 수 있게 한다.
- 남은 예산이 음수 → "초과 ₩3,000"처럼 표시한다(CHL-R8).
- 연속 기록: 오늘 아직 기록하지 않았으면 어제까지의 연속 일수를 유지해서 보여 준다.
- 숫자 합계는 `numeric`으로 계산해서 소수(거리 km) 오차를 막는다.
- 목표값이나 예산을 줄여서 이미 달성·초과가 됨 → 진행률을 즉시 다시 계산해서 보여 준다. 기록은 바꾸지 않는다(CHL-R11).
- 종료일을 오늘 이전으로 줄이려 함 → 거부한다. 종료일은 오늘 이후로만 바꿀 수 있다.
- 참여를 취소한 사람의 기록 → 진행률 목록에서는 빠지고, 하루 영상과 "내 기록"에는 남는다(CHL-R16).
- 그룹 owner가 바뀜 → 수정 권한도 새 owner에게 넘어간다.

## 테스트
| 대상 | 방법 | 수락 기준 |
|---|---|---|
| 생성 폼 zod 스키마(타입별 필수 값, metric 필수) | Jest | CHL-R2, R4 |
| `create_challenge` RPC 성공/실패, check 제약 | pgTAP (`test:db`) | CHL-R1~R5 |
| 비멤버 select/insert 거부 | pgTAP | CHL-R1, R10 |
| `challenge_progress` 타입별 계산, 연속 기록, 초과 예산 | pgTAP | CHL-R7~R9 |
| 마법사 → 상세 → 참여 → 진행률 표시 | 기기 E2E | CHL-R1, R6~R9 |
| `update_challenge` 허용 키, 항목 수정 거부, 권한(만든 사람·owner) | pgTAP | CHL-R11, R12 |
| `custom_title` 타인 조회 불가, `displayTitle` 분기 | pgTAP, Jest | CHL-R13 |
| 아이콘 길이 상한, `ranking_enabled` 기본값 | pgTAP | CHL-R14, R15 |
| 이모지 1개·허용 목록 검사 | Jest | CHL-R14 |
| 중간 참여, 취소 후 기록 유지, 종료 후 기록 거부 | pgTAP | CHL-R16, R17 |
| 상한(항목 5개, 라벨 20자, 선택지 10개, per_day/interval 범위, 음수 금액) | pgTAP, Jest | CHL-R18 |
