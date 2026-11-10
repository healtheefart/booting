# 01. 로그인·프로필 — 작업
> 관련 문서: [요구사항](requirements.md) · [설계](design.md)

- [ ] T1 카카오 디벨로퍼스 앱 등록(키 해시), 구글 OAuth 클라이언트, Apple Sign in 설정, Supabase Auth 제공자 연결 — AUTH-R1 · 1주차
- [ ] T2 `profiles` 마이그레이션(컬럼, 닉네임 2~12자 check, `age_confirmed_at`, `avatar`·`activity_status` 포함)과 `handle_new_user` 트리거 — AUTH-R3, R4, R11 · 1주차
- [ ] T3 `profiles` RLS, `public_profiles` view, pgTAP 테스트 — AUTH-R10 · 1주차
- [ ] T4 `src/lib/supabase.ts`: secure-store 세션 어댑터, AppState 기반 자동 갱신 — AUTH-R8 · 1주차
- [ ] T5 로그인 화면과 OAuth 콜백(code 중복 교환 방지, 취소/오류 처리, 콜드 스타트 딥링크) — AUTH-R1, R2 · 1주차
- [ ] T6 Apple 로그인(`expo-apple-authentication` + `signInWithIdToken`), iOS에서만 노출 — AUTH-R1 · 1주차
- [ ] T7 `_layout` 세션·온보딩 분기와 Jest 테스트 — AUTH-R3, R8 · 1주차
- [ ] T8 온보딩 화면: 닉네임 폼(zod), 아바타 업로드(`avatars` 버킷 정책 포함), 기본 아바타 — AUTH-R4, R5 · 1주차
- [ ] T9 설정 화면: 프로필 수정, 큰 글씨 모드 저장과 전역 적용 — AUTH-R5, R6 · 1주차
- [ ] T10 로그아웃: 이 기기 토큰 행 삭제, 캐시·스토어·대기열 정리 — AUTH-R9 · 1주차
- [ ] T11 `src/lib/push.ts`: 권한 요청, `register_push_token`으로 토큰 등록·갱신, 거부 안내 — AUTH-R7 · 2주차
- [ ] T12 iOS·Android 기기에서 세 제공자 로그인 E2E 확인 — AUTH-R1, R8, R9 · 1주차
- [ ] T13 `push_tokens` 테이블·RLS·`register_push_token` RPC, `DeviceNotRegistered` 정리, pgTAP — AUTH-R7, R10 · 2주차
- [ ] T14 온보딩: 만 14세 이상 확인 체크박스와 `age_confirmed_at` 저장, 미확인 시 진행 차단 — AUTH-R11 · 1주차
- [ ] T15 온보딩 기본값: 소셜 메타데이터에서 닉네임·사진 채우기(규칙 불일치 시 빈칸) + Jest — AUTH-R12 · 1주차
- [ ] T16 Supabase 자동 계정 연결 끄기, 카카오 이메일 선택 동의 설정, 설정 화면에 로그인 제공자 표시 — AUTH-R13 · 1주차
