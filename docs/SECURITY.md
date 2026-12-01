# 보안

코드 리뷰는 보안 항목을 이 문서 기준으로 검토한다.

## 접근 제어 (RLS)
- **모든 테이블에 RLS를 켠다.** 정책이 없는 테이블은 머지하지 않는다.
- **public 표는 마이그레이션으로만 만든다.** 대시보드(표 편집기·SQL 편집기 포함)에서 만들지 않는다. 대시보드로 만든 표는 RLS 정책 검토와 `rls-coverage.test.ts`를 거치지 않고, 이 테스트는 로컬 DB만 보므로 호스팅 DB에 생긴 표를 잡지 못한다. 마이그레이션(`postgres` 소유)으로 만든 표는 `20261123000411_revoke_truncate.sql`·`20261123000412_revoke_maintain.sql`의 기본 권한 회수가 적용되지만, `supabase_admin` 소유 기본 권한에는 앱 역할(`anon`, `authenticated`)의 TRUNCATE·REFERENCES·TRIGGER·MAINTAIN이 남아 있다. 호스팅 DB 확인 결과(2026-11-30, #151): `supabase_admin` 줄은 `anon=arwdDxtm`·`authenticated=arwdDxtm`, `postgres` 줄은 `arwd`다. 이 권한은 마이그레이션의 `postgres` 역할로 바꿀 수 없다.
- **확장(extension)은 public이 아닌 `extensions` 스키마에 켠다**(`create extension ... with schema extensions`). 확장이 만든 표는 RLS가 꺼진 채 생기고, 확장 스크립트의 권한 부여나 설치 역할의 기본 권한이 적용돼 `postgres`의 기본 권한 회수가 닿지 않은 채 PostgREST로 노출될 수 있다(#164). `rls-coverage.test.ts`는 로컬 테스트 DB(PGlite)의 public 스키마에 확장이나 확장 소속 객체가 있으면 잡는다. 한계: 테스트 DB는 확장을 싣지 않으므로 호스팅에서 켠 확장, 대시보드(Database → Extensions)로 켠 확장, `pg_cron` 마이그레이션처럼 `if exists`로 감싼 확장 의존 코드는 잡지 못한다. 대시보드에서 켤 때도 스키마를 `extensions`로 고른다. 확장을 켜는 마이그레이션이 필요해지면 테스트 DB의 확장 로딩과 `stubs.sql`의 `extensions` 스키마를 같은 작업에서 정한다(지금 `stubs.sql`에는 `extensions` 스키마가 없다).
- 기본 정책은 "요청한 사용자(`auth.uid()`)가 그 행의 그룹 멤버일 때만"이다. 멤버 확인은 `is_group_member(group_id)` 같은 `security definer` 함수 하나로 통일한다.
- `security definer` 함수는 `set search_path = ''`로 고정하고, 함수 안에서 `auth.uid()`를 직접 확인한다. 예외로 `forget_push_token`은 로그인 없이 부르며, 토큰 값과 소유자 id가 모두 맞는 `push_tokens` 행만 지우고 결과를 돌려주지 않는다([ADR-0026](design-docs/decisions/ADR-0026-forget-push-token.md)).
- 쓰기 정책에서는 `user_id = auth.uid()`처럼 본인만 쓸 수 있게 한다. 다른 사람 명의로 기록, 메시지, 리액션을 만들 수 없어야 한다.
- 차단한 사용자의 콘텐츠는 차단한 사람에게 보이지 않게 한다. 채팅은 접어서 보여 주고, 기록·하루 영상·댓글·랭킹에서는 뺀다. 차단한 사람이 보낸 찌르기와 챙겨주기도 받지 않는다. 차단당한 사람은 차단 사실을 알 수 없다([08-social](specs/08-social/requirements.md)).
- 기록 도착 시각 검증: 찍은 지 24시간이 넘었거나 서버 시각보다 5분 넘게 앞선 `captured_at`은 DB에서 거절한다([ADR-0009](design-docs/decisions/ADR-0009-offline-upload-queue.md)).

## 키와 비밀
- 앱(`EXPO_PUBLIC_*`)에는 Supabase URL과 publishable(anon) 키만 넣는다.
- `service_role` 키, 카카오 앱 시크릿, Expo 액세스 토큰은 Edge Function 시크릿이나 EAS 시크릿에만 둔다. 저장소에 커밋하지 않는다.
- 아래 Edge Function 시크릿도 앱에 넣지 않는다(`EXPO_PUBLIC_*`로 만들지 않는다). 여기에는 이름만 적고 값은 적지 않는다. Edge Function이 `Deno.env.get`으로 읽는 이름은 Supabase가 기본으로 주는 이름(`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL`)을 빼고 모두 여기에 적는다(`scripts/security-doc-keys.test.ts`가 확인한다).
  - 새면 안 되는 비밀:
    - 푸시 발송 호출(`send-push`): `SEND_PUSH_SECRET`(Vault에도 같은 값)
    - 영상 정리 호출(`purge-storage`): `PURGE_STORAGE_SECRET`(Vault `purge_storage_secret`과 같은 값)
    - Apple 로그인 연결 끊기(계정 삭제, #18): `APPLE_PRIVATE_KEY`
    - 카카오 연결 끊기(계정 삭제, #18): `KAKAO_ADMIN_KEY`
    - 신고 운영자 알림 호출: `NOTIFY_OPERATOR_SECRET`
  - 설정용 식별자(공개돼도 바로 위험하지 않지만 앱에 둘 이유가 없다): `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_CLIENT_ID`(Apple 연결 끊기), `OPERATOR_USER_ID`(신고 운영자 알림을 받을 사용자)
- `.env*` 파일은 `.gitignore`에 넣는다.

## 민감 데이터
| 데이터 | 규칙 |
|---|---|
| `push_tokens` (기기별) | 본인만 읽고 쓴다. 다른 멤버에게 보이는 view나 RPC에 포함하지 않는다. 푸시는 Edge Function이 서버에서 조회한다. 만료된 토큰은 Expo 응답에 따라 지운다. 예외로 오프라인 로그아웃 뒤에는 `forget_push_token`이 로그인 없이 토큰 값과 소유자 id가 모두 맞는 행만 지운다([ADR-0026](design-docs/decisions/ADR-0026-forget-push-token.md)) |
| `challenge_participants.custom_title` | 본인만 읽는다. 다른 멤버에게는 기본 제목만 보인다 |
| 챙겨주기 상태 | 보호자와 받는 사람만 읽는다 |
| 내 기록(여러 그룹을 모은 것) | 본인만 조회한다. 다른 사람의 기록 모음을 돌려주는 RPC는 만들지 않는다 |
| 영상, 썸네일, 사진(Storage) | 비공개 버킷. 경로에 `group_id`를 넣고, Storage 정책으로 그룹 멤버만 읽게 한다. 예외로 본인이 올린 영상·썸네일은 그룹을 나간 뒤에도 본인이 읽는다(`owner = auth.uid()`, [ADR-0021](design-docs/decisions/ADR-0021-own-clips-storage-select.md)). 앱에는 만료가 짧은 서명 URL만 준다 |
| 입력값(금액 등) | 그룹 안에서만 보인다. 로그와 Sentry에 남기지 않는다 |
| 위치(2차 그룹 공간) | DB에 저장하지 않는다 |

## 인증
- OAuth 리디렉션은 PKCE를 쓰고, 인증 코드를 한 번만 교환한다(중복 교환 경쟁 상태 주의).
- 초대 코드는 추측할 수 없는 길이로 만들고, 만료(7일)와 그룹 정원(30명)을 DB에서 확인한다.

## 남용 방지
- 찌르기는 같은 대상에게 1시간 1회로 DB에서 제한한다.
- 기록은 하루 30개 상한을 DB 트리거에서 강제한다.
- 신고는 운영자가 확인할 수 있게 저장한다(UGC 정책, Apple 1.2). 신고한 사람의 화면에서는 바로 숨긴다. 서로 다른 3명이 신고하면 그룹 전체에서 자동으로 숨긴다. 운영자는 알림을 받고 24시간 안에 확인한다.
- 챙겨주기는 수락 절차 없이 바로 가므로, 받는 사람은 언제든 그 보호자의 챙겨주기를 그만 받을 수 있다(DB가 이후 보내기를 거부한다). 같은 보호자가 같은 받는 사람에게는 다시 알리는 중인 챙겨주기를 1건만 두고, 새로 보내기는 10분에 1번, 하루(KST 새벽 4시 기준) 10번까지만 허용한다(DB가 강제, [ADR-0022](design-docs/decisions/ADR-0022-care-one-time.md)).

## 개인정보
- 개인정보처리방침에 영상과 음성 수집, 보관 기간, 삭제 방법을 적는다.
- 만 14세 이상만 가입할 수 있다. 가입할 때 확인을 받는다.
- 보존과 삭제 규칙은 [ADR-0007](design-docs/decisions/ADR-0007-data-retention.md)을 따른다.
  - 탈퇴하면 프로필, 기록, 영상, 푸시 토큰, 챙겨주기를 지운다. 메시지와 댓글은 "탈퇴한 사용자"로 익명화한다.
  - 영상은 찍은 날로부터 1년 동안 보관한다.
- 로그에 이메일, 토큰, 서명 URL을 남기지 않는다.
