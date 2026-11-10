# 02. 그룹·초대 — 작업
> 관련 문서: [요구사항](requirements.md) · [설계](design.md)

- [ ] T1 `groups`, `group_members`, `group_invites` 마이그레이션 — GRP-R1, R4 · 1주차
- [ ] T2 `is_group_member` 헬퍼와 세 테이블 RLS, pgTAP 접근 테스트 — GRP-R3 · 1주차
- [ ] T3 RPC `create_group`, `create_invite`, `preview_invite`, `accept_invite`(잠금, 30명, 만료, 중복), `leave_group` — GRP-R1, R4, R6, R7, R8, R10 · 1주차
- [ ] T4 RPC pgTAP 테스트(만료, 상한, 동시 수락, 나가기 후 접근) — GRP-R6, R7, R8, R10 · 1주차
- [ ] T5 그룹 목록·만들기 화면 — GRP-R1, R2 · 1주차
- [ ] T6 그룹 정보 화면: 멤버 목록, 나가기(구독·캐시 정리) — GRP-R9, R10 · 1주차
- [ ] T7 초대하기: 링크 생성, 카카오 공유 SDK 템플릿, 시스템 공유 — GRP-R5 · 1주차
- [ ] T8 Universal Link/App Link 설정(도메인, `apple-app-site-association`, `assetlinks.json`, 앱 미설치 시 스토어 이동 페이지) — GRP-R5, R19 · 1주차
- [ ] T9 `src/lib/deeplink.ts`: 링크 파싱, 로그인 전 코드 보관, 온보딩 후 이동 + Jest — GRP-R6 · 1주차
- [ ] T10 초대 미리보기·참여 화면, 오류 코드별 안내 — GRP-R6, R7, R8 · 1주차
- [ ] T11 가입·나가기 system 메시지(채팅 테이블이 생긴 뒤 연결) — GRP-R10, R11 · 2주차
- [ ] T12 기기 2대 E2E: 카톡으로 초대 → 다른 계정으로 참여 → 나가기 — GRP-R5, R6, R10 · 1주차
- [ ] T13 `group_members.left_at`, owner 한 명 partial unique, `is_group_member`의 `left_at` 조건 — GRP-R12, R16 · 1주차
- [ ] T14 RPC `rename_group`·`kick_member`·`transfer_owner`·`delete_group`과 내부 `succeed_owner` + pgTAP — GRP-R12~R15 · 1주차
- [ ] T15 `leave_group` 보강: owner 자동 승계, 마지막 멤버면 그룹 삭제 + pgTAP — GRP-R10, R15 · 1주차
- [ ] T16 `storage_deletions`와 pg_cron + Edge Function으로 Storage 파일 삭제 — GRP-R10, R14 · 2주차
- [ ] T17 그룹 정보 화면 owner 메뉴(이름 변경, 내보내기, 방장 넘기기, 그룹 삭제 두 번 확인), 나가기 경고 — GRP-R12~R15 · 1주차
- [ ] T18 나간 멤버 "(나감)" 표시 — GRP-R16 · 2주차
- [ ] T19 그룹 이름 1~20자 check와 zod, 1인당 10개 상한(`create_group`, `accept_invite`)과 안내 문구 — GRP-R17, R18 · 1주차
- [ ] T20 (사람) 초대 도메인 이름 정하고 구매, 정적 페이지 호스팅(AASA, assetlinks, 스토어 안내) — GRP-R19 · 1주차 전
- [ ] T21 `group_bans` 테이블, `kick_member`가 등록, `accept_invite` 거절, `unban_member`와 "내보낸 멤버" 목록 화면, pgTAP — GRP-R20 · 1주차
