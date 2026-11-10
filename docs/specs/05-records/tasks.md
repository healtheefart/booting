# 05. 기록 — 작업
> 상태: 초안 · 관련 문서: [요구사항](requirements.md) · [설계](design.md) · [로드맵](../../exec-plans/roadmap.md)

- [ ] T1 `records` 테이블, RLS, Storage `records` 버킷 정책 — REC-R6, R11 · 3주차
- [ ] T2 `src/lib/day-key`와 DB 함수(새벽 4시 KST), Jest·pgTAP 경계 테스트 — REC-R8 · 3주차
- [ ] T3 카메라 화면(vision-camera, 누르는 동안 녹화, 2초 미만 폐기, 5초 자동 정지, 720p ~2Mbps) — REC-R1, R2, R3 · 3주차
- [ ] T4 카메라·마이크 권한 안내와 설정 이동 — REC-R1 · 3주차
- [ ] T5 미리보기(반복 재생, 다시 찍기) — REC-R4 · 3주차
- [ ] T6 업로드 큐(영속화, 클라이언트 id, 재시도, 썸네일 생성) — REC-R6 · 3주차
- [ ] T7 `buildZodSchema`와 동적 입력 폼 화면, Jest 테스트 — REC-R5 · 4주차
- [ ] T8 `records_before_insert` 트리거(참여자·기간, day_key, values 검증, 기록 제한·30개 상한)와 pgTAP 테스트 — REC-R7, R8 · 4주차
- [ ] T9 `records_after_insert` 트리거(채팅 system 메시지, activity_status)와 pgTAP 테스트 — REC-R9, R10 · 4주차
- [ ] T10 서버 검증 오류 안내, 기록 후 진행률·하루 영상 캐시 무효화 — REC-R6, R7 · 4주차
- [ ] T11 기기 E2E: iOS·Android 촬영 → 저장 → 채팅 게시, 비행기 모드 재시도 — REC-R1~R6, R9 · 4주차
- [ ] T12 카메라 전후면 전환(방향 기억)과 플래시 — REC-R15 · 3주차
- [ ] T13 업로드 큐 재시도 규칙(일시/영구 분류, full jitter 15분, Retry-After, 오프라인 미계수, 10회 후 stalled, "올리는 중"/"다시 시도/삭제" UI)과 Jest — REC-R6, R14 · 3주차
- [ ] T14 트리거에 24시간·5분 미래 검사 추가와 pgTAP — REC-R13 · 4주차
- [ ] T15 `delete_record` RPC, update 차단 RLS, 기록 카드 삭제 메뉴, 캐시 무효화 — REC-R12 · 4주차
- [ ] T16 `storage_deletions` 대기열과 처리 Edge Function, `expire_record_media` pg_cron, 하루 영상 만료 표시 — REC-R16 · 4주차
- [ ] T17 `notify_media_expiring` pg_cron과 푸시 딥링크(내 기록 날짜), pgTAP(대상 선정) — REC-R17 · 7주차
