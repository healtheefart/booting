# 04. 챌린지 — 작업
> 상태: 초안 · 관련 문서: [요구사항](requirements.md) · [설계](design.md) · [로드맵](../../exec-plans/roadmap.md)

- [ ] T1 `challenges`, `challenge_fields`, `challenge_participants` 마이그레이션과 check 제약 — CHL-R1, R2, R5 · 3주차
- [ ] T2 세 테이블 RLS 정책(그룹 멤버만 조회, 참여는 본인만) — CHL-R6, R10 · 3주차
- [ ] T3 `create_challenge` RPC(트랜잭션, metric 검사, 만든 사람 참여 등록) — CHL-R1, R3, R4 · 3주차
- [ ] T4 T1~T3 pgTAP 테스트 — CHL-R1~R6, R10 · 3주차
- [ ] T5 생성 폼 zod 스키마와 Jest 테스트 — CHL-R2, R4 · 3주차
- [ ] T6 생성 마법사 화면(타입, 기간·목표, 기록 제한) — CHL-R1, R2, R5 · 3주차
- [ ] T7 입력 항목 빌더(추가, 형식, 필수, 순서, 집계 항목 지정) — CHL-R3, R4 · 3주차
- [ ] T8 챌린지 목록·상세 화면, 참여하기 — CHL-R6, R10 · 3주차
- [ ] T9 `challenge_progress`(달성률, 연속 기록, 누적값, 남은 예산)와 pgTAP 테스트 — CHL-R7, R8, R9 · 4주차
- [ ] T10 상세 화면 진행률 표시와 기록 후 캐시 무효화 — CHL-R7, R8, R9 · 4주차
- [ ] T11 챌린지 생성 시 채팅 system 메시지 — CHL-R1 · 4주차
- [ ] T12 `icon`, `ranking_enabled`, `custom_title` 컬럼과 상한 제약(항목 5개, 라벨 20자, 선택지 10개, record_limit 범위) — CHL-R13, R14, R15, R18 · 3주차
- [ ] T13 생성 마법사에 아이콘 선택과 랭킹 토글(기본 꺼짐) — CHL-R14, R15 · 3주차
- [ ] T14 `update_challenge`·`delete_challenge` RPC, 시작 후 항목 수정 차단 트리거, 수정 화면 — CHL-R11, R12 · 4주차
- [ ] T15 참여 취소, 중간 참여, 종료 후 기록 차단(records 트리거 연동) — CHL-R16, R17 · 4주차
- [ ] T16 내 제목 정하기와 `displayTitle` 공용 함수, `challenge_participants_public` view — CHL-R13 · 4주차
- [ ] T17 T12~T16 pgTAP·Jest 테스트 — CHL-R11~R18 · 4주차
