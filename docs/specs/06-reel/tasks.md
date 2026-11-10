# 06. 하루 영상 — 작업
> 상태: 초안(미정 반영 2026-11-10) · 관련 문서: [요구사항](requirements.md) · [설계](design.md)

- [ ] T1 `day_reel` RPC 마이그레이션(`video_expired` 포함)과 pgTAP 테스트 — REEL-R1, R2, R11 · 5주차
- [ ] T2 영상 버킷 Storage 읽기 정책(그룹 멤버만)과 테스트 — REEL-R2 · 5주차
- [ ] T3 `app/challenge/[id]/reel/[userId]/[day].tsx` 화면, `day_reel` 쿼리 훅, 빈 날 진입점 숨김 — REEL-R1, R9 · 5주차
- [ ] T4 플레이어 2개 교대와 미리 불러오기, 화면을 떠날 때 해제 — REEL-R3 · 5주차
- [ ] T5 실패·만료 클립 건너뛰기, 서명 URL(1시간) 만료 시 다시 발급 — REEL-R10, R11, R13 · 5주차
- [ ] T6 촬영 시각·입력값 오버레이와 표시 함수 Jest 테스트 — REEL-R4 · 5주차
- [ ] T7 `modules/clip-merger` iOS 구현(AVMutableComposition + AVAssetExportSession, 개수 상한 없음, 진행률·취소) — REEL-R5, R12 · 5주차
- [ ] T8 `modules/clip-merger` Android 구현(Media3 Transformer Composition, 개수 상한 없음, 진행률·취소) — REEL-R5, R12 · 5주차
- [ ] T9 `mergeJobStore`: 내려받기 → 합치기, 진행률 시트, 취소, 다른 화면 이동 시 계속, 앱 시작 시 남은 임시 파일 정리 — REEL-R8, R12, R13 · 5주차
- [ ] T10 갤러리 저장(권한 처리, 파일 이름 규칙) — REEL-R6 · 5주차
- [ ] T11 시스템 공유 시트 연동 — REEL-R7 · 5주차
- [ ] T12 기기 E2E: 클립 30개 합치기(소리 포함 재생, 처리 시간), 카톡 공유, 합치는 중 화면 이동(iOS·Android) — REEL-R5, R6, R7, R12, R13 · 5주차
