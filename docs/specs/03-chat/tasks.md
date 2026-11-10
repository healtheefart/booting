# 03. 그룹 채팅 — 작업
> 관련 문서: [요구사항](requirements.md) · [설계](design.md)

- [ ] T1 `messages` 마이그레이션(check 제약, 인덱스, Realtime publication) — CHAT-R1, R4, R5 · 2주차
- [ ] T2 `messages` RLS와 pgTAP 테스트(비멤버, sender 위조, system 삽입, 수정·삭제 차단) — CHAT-R7 · 2주차
- [ ] T3 채팅 화면: 역순 가상화 목록, 무한 스크롤, 입력창 — CHAT-R1, R4 · 2주차
- [ ] T4 보내기 훅: 클라이언트 id, 낙관적 표시, 실패·다시 보내기 + Jest — CHAT-R1, R2 · 2주차
- [ ] T5 Realtime 구독 훅: id 병합, 화면 이탈 시 해제, 재연결·포그라운드 복귀 재동기화 + Jest — CHAT-R3 · 2주차
- [ ] T6 system 메시지 컴포넌트와 `ref_type`별 이동(02-groups 가입·나가기 메시지 먼저 연결) — CHAT-R6 · 2주차
- [ ] T7 Edge Function `send-push`와 messages INSERT 트리거 → `push_outbox`, 보낸 사람·`chat_muted` 제외, `push_tokens` 전체로 발송 — CHAT-R8, R10 · 2주차
- [ ] T8 푸시 탭 시 채팅 이동, 같은 채팅을 보고 있으면 포그라운드 알림 억제 — CHAT-R8 · 2주차
- [ ] T9 사진 보내기: 1장 선택, 긴 변 1600px JPEG 리사이즈, `chat-images` 버킷 정책, 업로드 후 INSERT, 서명 URL 표시 — CHAT-R5 · 2주차 (일정이 밀리면 출시 후로 미룸, 2순위)
- [ ] T10 활동 자동 게시 표시 확인(05-records 트리거와 연결) — CHAT-R6 · 4주차
- [ ] T11 접근성: 큰 글씨 말풍선, 메시지 접근성 레이블 — CHAT-R9 · 7주차
- [ ] T12 기기 2대 E2E: 실시간 송수신, 오프라인 후 재동기화, 푸시 — CHAT-R1, R3, R8 · 2주차
- [ ] T13 `group_members.last_read_at`·`chat_muted`, RPC `mark_read`·`set_chat_muted`·`unread_counts` + pgTAP — CHAT-R10, R12 · 2주차
- [ ] T14 그룹 목록 안 읽은 수 배지, 채팅 화면 읽음 갱신(쓰로틀) + Jest — CHAT-R12 · 2주차
- [ ] T15 그룹 정보 "채팅 알림" 스위치, OS 알림 꺼짐 안내 배너와 설정 이동 — CHAT-R10 · 2주차
- [ ] T16 `push_outbox`와 1분 묶음 발송(pg_cron 1분) + 테스트 — CHAT-R11 · 2주차
- [ ] T17 활동 소식 푸시: 기록 system 메시지 대상 포함, 받는 사람 개인 제목 적용 — CHAT-R14 · 4주차
- [ ] T18 메시지 1,000자 check와 zod, 그룹 삭제 cascade 확인 — CHAT-R1, R13 · 2주차
- [ ] T19 `system_kind` 컬럼과 푸시 대상 필터, 안내 메시지 푸시가 없음을 확인하는 테스트 — CHAT-R15 · 2주차
