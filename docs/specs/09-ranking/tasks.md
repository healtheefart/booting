# 09. 통계·랭킹 — 작업
> 상태: 초안(미정 반영 2026-11-10) · 관련 문서: [요구사항](requirements.md) · [설계](design.md)
> 일정이 밀리면 이 목록 전체를 가장 먼저 출시 후 업데이트로 미룬다. T1은 04-challenges 진행률과 겹치므로 남긴다. 이때 `ranking_enabled` 컬럼(04-challenges)은 기본 false로 그대로 둔다.

- [ ] T1 챌린지 상세 개인 통계 카드(`challenge_progress` 사용, 연속 기록 day_key) — RANK-R1, R7 · 7주차
- [ ] T2 `challenge_ranking` RPC 마이그레이션(타입별 정렬, 공동 순위, 예산 초과, 차단 제외, `ranking_enabled` 확인)과 pgTAP 테스트 — RANK-R2, R3, R4, R5, R8, R9, R10 · 7주차
- [ ] T3 `app/challenge/[id]/ranking.tsx` 화면(공동 순위 표시, 예산 초과 구역), `ranking_enabled`일 때만 진입 버튼 — RANK-R2, R3, R4, R5, R8, R9 · 7주차
- [ ] T4 기록 저장·삭제와 랭킹 설정 변경 시 통계·랭킹 쿼리 무효화, Jest 테스트 — RANK-R6, R11 · 7주차
- [ ] T5 챌린지 만들기·수정 화면의 "랭킹 보여 주기" 스위치(기본 꺼짐, 04-challenges 화면과 함께) — RANK-R11 · 7주차
