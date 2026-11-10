# ADR-0002 백엔드로 Supabase 사용

- 상태: 확정 · 날짜: 2026-11-10

## 맥락
혼자 운영하므로 서버 관리를 최소로 줄여야 한다. 인증(카카오 포함), 파일 저장, 실시간 채팅, 예약 작업이 필요하다.

## 결정
Supabase(Postgres, Auth, Storage, Realtime, Edge Functions, pg_cron)를 쓴다. 초기에는 Pro 요금제($25/월)를 쓴다.

## 이유
- 카카오 로그인을 기본으로 지원한다.
- RLS로 "그룹 멤버만 접근"을 DB에서 강제할 수 있다.
- Realtime으로 채팅을, pg_cron과 Edge Functions로 반복 알림을 처리할 수 있다.
- Pro 요금제에 저장 100GB와 전송 250GB가 포함되어 있어 초기 규모에 충분하다.

## 대안
- Firebase: 관계형 데이터(그룹, 챌린지, 집계)와 SQL 기반 검증에 불리하다.
- 자체 서버: 운영 부담이 크다.

## 결과
비즈니스 규칙의 상당 부분이 SQL(트리거, RPC, RLS)에 들어간다. 그래서 DB 테스트(`test:db`)가 필수다.
