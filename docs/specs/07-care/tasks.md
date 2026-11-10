# 07. 챙겨주기 알림 — 작업
> 상태: 초안(미정 반영 2026-11-10) · 관련 문서: [요구사항](requirements.md) · [설계](design.md)

- [ ] T1 `care_reminders`(days, message, status, check 제약), `care_reminder_instances` 마이그레이션과 RLS, pgTAP 테스트 — CARE-R1, R7, R11, R12 · 6주차
- [ ] T2 인스턴스 생성 로직(KST, 요일·여러 시각, 일 단위)과 테스트 — CARE-R1, R6, R10 · 6주차
- [ ] T3 RPC `respond_care_request`, `stop_care_reminder`와 보호자 푸시, pgTAP 테스트 — CARE-R8, R9 · 6주차
- [ ] T4 Edge Function `dispatch-reminders`(발송 대상 선정, 행 잠금, 모든 기기 토큰, 회차 갱신, 미확인 전이) — CARE-R2, R3, R5 · 6주차
- [ ] T5 받지 못할 수 있음 판정과 보호자 안내(만들 때, 발송 시각, 하루 1회) — CARE-R13 · 6주차
- [ ] T6 `pg_cron` 1분 스케줄과 일일 인스턴스 생성 스케줄 등록 — CARE-R2, R3, R10 · 6주차
- [ ] T7 RPC `acknowledge_reminder`와 보호자 푸시, pgTAP 테스트 — CARE-R4 · 6주차
- [ ] T8 그룹 이탈 트리거(알림 `ended`, 인스턴스 취소)와 pgTAP 테스트 — CARE-R14 · 6주차
- [ ] T9 알림 목록, 만들기·수정 화면(요일 칩, 여러 시각, 문구 50자, 예시 버튼) — CARE-R1, R6, R10, R11, R12 · 6주차
- [ ] T10 수락·거절 화면, 그만 받기 버튼, 푸시 딥링크 → 확인 화면 — CARE-R4, R8, R9 · 6주차
- [ ] T11 기기 E2E: 수락 → 간격 1분·3회, 확인·미확인 두 경로, 거절, 그만 받기 — CARE-R2, R3, R4, R5, R8, R9 · 6주차
