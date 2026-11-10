# 09. 통계·랭킹 — 설계
> 상태: 초안(미정 반영 2026-11-10) · 관련 문서: [요구사항](requirements.md) · [작업](tasks.md)

## 화면
- `app/challenge/[id]/ranking.tsx`: 순위 목록(프로필 사진, 닉네임, 지표 값). 내 순위를 강조한다. 예산 초과인 사람은 구분선 아래에 "예산 초과" 배지와 함께 보여 준다. 같은 순위는 같은 번호로 표시한다.
- 챌린지 상세: 위쪽에 개인 통계 카드를 둔다. 통계 계산은 `challenge_progress`를 쓰므로 랭킹을 미뤄도 이 카드는 남는다. "랭킹" 진입 버튼은 `ranking_enabled = true`일 때만 보여 준다.
- 챌린지 만들기·수정 화면: "랭킹 보여 주기" 스위치(기본 꺼짐). 화면은 [04-challenges](../04-challenges/design.md)에 둔다.

## 데이터
- 원본: `records`, `challenges`(type, goal_value, budget_amount, metric_field_id, start_date, end_date, `ranking_enabled bool not null default false`), `challenge_participants`. `ranking_enabled` 컬럼은 04-challenges 마이그레이션에서 만든다.
- 개인 지표: 기존 view/RPC `challenge_progress`(달성률, 연속 기록, 누적값, 남은 예산)를 다시 쓴다. 이 정의는 [04-challenges](../04-challenges/design.md)에서 관리한다.
  - 연속 기록: day_key의 서로 다른 날짜를 모아, 오늘 또는 어제부터 거꾸로 이어진 일수를 센다(RANK-R7).
- RPC `challenge_ranking(p_challenge_id uuid)`
  - `ranking_enabled = false`이면 0행을 돌려준다(RANK-R5).
  - 참여자별 `challenge_progress` 값을 모아 타입별 규칙으로 정렬하고, `rank()` 윈도 함수로 공동 순위를 붙인다(RANK-R8).
    - 인증형: `order by completion_rate desc, streak desc`
    - 누적형: `order by accumulated desc`
    - 예산형: `order by (spent > budget) asc, case when spent <= budget then remaining_ratio end desc, case when spent > budget then spent - budget end asc`. `over_budget bool`도 함께 돌려준다(RANK-R9).
  - 차단 제외(RANK-R10): 순위는 전체 참여자 기준으로 먼저 매긴다. 그다음 바깥 쿼리에서 `blocks`(blocker_id = auth.uid())에 있는 참여자 행을 뺀다. 그래서 순위 번호는 바뀌지 않는다.
  - `security invoker`로 둬서 `records`와 `challenge_participants`의 RLS를 적용한다.
- 사용자 30명 이하, 챌린지당 기록이 적어서 처음에는 조회할 때마다 계산한다. 느려지면 materialized view나 집계 테이블로 바꾼다.

## 흐름
1. 챌린지 상세 → `ranking_enabled`가 참이면 랭킹 버튼을 보여 준다 → 랭킹 화면에서 TanStack Query로 `challenge_ranking`을 부른다.
2. 기록을 저장하거나 지우는 데 성공하면 `challenge_progress`, `challenge_ranking` 쿼리 캐시를 무효화한다(RANK-R6).
3. 랭킹 설정을 바꾸면 챌린지 상세와 랭킹 쿼리를 무효화한다(RANK-R11).

## 엣지 케이스
- 기록이 하나도 없는 참여자: 0으로 표시하고 맨 아래에 둔다(모두 0이면 공동 순위).
- 챌린지 시작 전이거나 종료 후: 종료 후에도 마지막 순위를 읽기 전용으로 보여 준다.
- 예산이 0원인 챌린지(0으로 나누기): 04-challenges 제약상 예산은 0 이상이다. 0원이면 비율을 0으로 처리하고, 1원이라도 쓰면 초과다.
- 중간에 참여한 사람의 달성률: 정의대로 기록한 날 수 ÷ 목표 횟수다.
- 챌린지에서 빠진 참여자: 참여를 취소하면 랭킹에서 뺀다. 기록은 남는다.
- 탈퇴한 사용자: 기록이 지워지므로 랭킹에서 빠진다.
- 랭킹을 켰다가 끈 경우: 랭킹 화면에 있던 사용자는 다음 조회 때 빈 화면이 되고 "랭킹이 꺼졌어요"를 보게 된다.

## 테스트
| 수락 기준 | 방법 |
|---|---|
| RANK-R1 | pgTAP(test:db): 타입별 `challenge_progress` 값 검증(예산형 3건 기록 후 남은 예산, 인증형 하루 여러 번 기록 시 날 수 기준) |
| RANK-R2, R3, R4 | pgTAP(test:db): 고정 데이터로 정렬 |
| RANK-R5, R11 | pgTAP(test:db): 그룹 멤버가 아니면 0행, 참여자가 아니면 제외, `ranking_enabled=false`면 0행, 기본값이 false인지 |
| RANK-R6 | Jest: 기록 저장·삭제 뮤테이션이 관련 쿼리 키를 무효화하는지 |
| RANK-R7 | pgTAP: 연속 기록(어제까지 이어짐, 하루 건너뜀, 새벽 4시 경계) |
| RANK-R8 | pgTAP: 동점이면 같은 순위, 다음 순위 건너뜀 |
| RANK-R9 | pgTAP: 초과한 사람이 아래에, 초과액 오름차순, `over_budget` |
| RANK-R10 | pgTAP: 차단한 사용자 행은 빠지고 다른 사람의 rank 값은 그대로 |
