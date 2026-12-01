# ADR-0027: 계정 삭제 때 Apple 토큰 철회와 카카오 연결 끊기

- 상태: 확정 · 날짜: 2026-12-01 · 관련: [ADR-0007](ADR-0007-data-retention.md), 이슈 #18, 결정 M5-Q1(A안), SOC-R7·R13

## 맥락
앱 안 계정 삭제(SOC-R7, Apple 5.1.1(v))는 앱 데이터와 auth 사용자만 지우면 Apple·카카오 쪽에 앱 연결이 남는다. Apple은 Sign in with Apple 사용자의 계정 삭제 때 토큰 철회(REST `/auth/revoke`)를 요구하고, 카카오는 연결 끊기(`/v1/user/unlink`)로 앱과의 연결을 정리한다. 두 호출 모두 앱에 둘 수 없는 비밀(Apple 개인 키, 카카오 Admin 키)이 필요하다.

## 결정
1. 계정 삭제는 Edge Function `delete-account` 한 곳에서 한다. 지울 사용자는 요청 JWT(`auth.getUser`)로만 정하고, 로그인 방식과 카카오 회원번호는 `auth.admin.getUserById(uid)`의 identities에서만 읽는다. 본문에서는 `authorizationCode`만 받는다.
2. Apple: 토큰을 미리 저장하지 않는다. 앱은 Apple 로그인 사용자일 때만 삭제 확인 뒤 Apple 로그인을 한 번 더 해 `authorizationCode`를 받아 보낸다(사용자가 취소하면 삭제를 시작하지 않는다). 서버는 ES256 `client_secret`을 Web Crypto로 만들어 `/auth/token`으로 바꾼 뒤 refresh token(없으면 access token)을 `/auth/revoke`로 철회한다.
3. 카카오: Admin 키(`KakaoAK`)로 `/v1/user/unlink`(`target_id_type=user_id`)를 부른다. 회원번호가 숫자가 아니면 보내지 않는다.
4. 순서: 철회·연결 끊기 → `delete_account_data(uid)`(service_role 전용, 멱등) → `auth.admin.deleteUser(uid)`. 철회·연결 끊기가 실패하거나 시크릿이 없으면 오류만 기록하고 삭제는 끝까지 간다. 데이터 삭제가 실패하면 auth는 지우지 않고 앱이 "다시 시도"를 보여 준다.
5. 비밀값은 Edge Function 시크릿 `APPLE_TEAM_ID`·`APPLE_KEY_ID`·`APPLE_PRIVATE_KEY`·`APPLE_CLIENT_ID`·`KAKAO_ADMIN_KEY`에만 둔다. `APPLE_CLIENT_ID`는 Services ID가 아니라 앱 번들 ID(`app.booting`)다(앱의 네이티브 Apple 로그인이 받은 `authorizationCode`의 client_id). 로그에는 단계 이름·HTTP 상태·공급자 `error` 코드만 남긴다(요청·응답 본문, 예외 객체, 토큰·code·이메일·id 금지).
6. 판단과 HTTP 호출은 `supabase/functions/_shared/delete-account.ts`에 의존성 주입으로 두고 Jest로 검증한다. `delete-account/index.ts`는 Supabase 클라이언트와 `fetch`를 넘기기만 한다.

## 이유
- 토큰을 미리 저장하지 않으면 유출될 장기 비밀이 하나 줄어든다. 삭제 때 한 번 더 로그인하는 것은 본인 확인도 겸한다.
- 외부 서비스 장애로 탈퇴가 막히면 사용자의 삭제 요청(개인정보)이 처리되지 않는다. 철회·끊기는 최선 노력으로 두고 기록만 남긴다.
- 외부 의존(JWT 라이브러리)을 더하지 않고 Deno·Node 공용 Web Crypto로 서명해 Jest에서 그대로 검증한다.

## 감수한 것
- Apple 재로그인 없이 삭제하는 경로(예: Apple 로그인이 아닌 기기에서의 Apple 사용자)는 철회를 건너뛴다(로그: `apple_revoke skipped reason=no_code`).
- 시크릿을 설정하기 전에는 철회·연결 끊기가 일어나지 않는다. 시크릿 설정과 실제 연결 끊김 확인은 사람 게이트(M5 Task 7 Step 10, #18)다.
