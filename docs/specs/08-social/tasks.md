# 08. 상호작용·안전 — 작업
> 상태: 초안(미정 반영 2026-11-10) · 관련 문서: [요구사항](requirements.md) · [설계](design.md)

- [ ] T1 `reactions`(6종 check), `comments`(300자, 수정 불가) 마이그레이션과 RLS, pgTAP 테스트 — SOC-R1, R2, R4 · 7주차
- [ ] T2 리액션 바와 댓글 시트 UI(기록, 하루 영상, 메시지) — SOC-R1, R2 · 7주차
- [ ] T3 `nudges`와 `send_nudge` RPC(오늘 미기록 대상, 1시간 제한, 차단 확인), 개인 제목 푸시, pgTAP 테스트 — SOC-R3, R10, R11 · 7주차
- [ ] T4 찌르기 버튼(대상이 아니면 비활성화, 쿨다운 표시) — SOC-R3, R10 · 7주차
- [ ] T5 `reports`(사유 5종), `hidden_contents`, 3명 자동 숨김 트리거, 운영자 알림 `notify-operator`, pgTAP 테스트 — SOC-R5, R14 · 7주차
- [ ] T6 `blocks`와 조회 필터(기록·하루 영상·댓글·랭킹 제외, 메시지 `is_blocked_sender`), 푸시 차단, pgTAP 테스트 — SOC-R6, R12 · 7주차
- [ ] T7 신고·차단 메뉴, 접힌 메시지 행, 차단 목록 화면 — SOC-R5, R6, R12 · 7주차
- [ ] T8 Edge Function `delete-account`(owner 승계, 기록·영상 삭제, 메시지·댓글 익명화, 멱등)와 계정 삭제 화면 — SOC-R7, R13 · 7주차
- [ ] T9 큰 글씨 모드(설정, `profiles.large_text`, 1.3배 × OS 배율, 상한 2.0) — SOC-R8 · 7주차
- [ ] T10 개인정보처리방침·이용약관 작성(영상 1년 보관 포함)과 링크 — SOC-R9 · 8주차
- [ ] T11 운영 절차 문서: 신고 24시간 처리, 대시보드에서 삭제·이용 제한하는 방법 — SOC-R14 · 8주차
- [ ] T12 기기 E2E: 신고·자동 숨김·차단·계정 삭제, 큰 글씨 화면 점검 — SOC-R5, R6, R7, R8, R12, R13, R14 · 8주차
