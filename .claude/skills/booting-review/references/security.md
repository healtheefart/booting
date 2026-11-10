# 보안 체크리스트

## Supabase DB
- **새 테이블에 RLS가 켜져 있는가**(`enable row level security`). 켜지 않은 테이블은 publishable 키만으로 누구나 읽고 쓸 수 있다 → 치명
- 정책이 **그룹 멤버 여부**(`is_group_member(group_id)`)나 **본인 여부**(`auth.uid()`)를 확인하는가. `using (true)`나 `to anon` 정책이 의도된 것인가
- `select`, `insert`, `update`, `delete` 정책이 각각 필요한 만큼만 열려 있는가. `update`에 `with check`가 있어서 다른 그룹으로 행을 옮기는 것을 막는가
- `security definer` 함수:
  - `set search_path = public`(또는 빈 값)이 고정되어 있는가
  - 함수 안에서 `auth.uid()`로 권한을 직접 검사하는가(RLS를 우회하므로)
  - `anon`의 실행 권한을 `revoke`했는가
- 민감 컬럼(`profiles.push_token` 등)을 컬럼 권한으로 숨겼는가. 새로 추가한 컬럼이 컬럼 단위 `grant` 목록에서 빠지거나 의도치 않게 노출되지 않는가
- 사용자 입력을 문자열로 이어 붙여 동적 SQL(`execute`)을 만들지 않는가

## 키와 비밀 정보
- 앱 코드나 `EXPO_PUBLIC_*` 환경 변수에 `service_role` 키, OAuth Client Secret, 카카오 Admin 키가 들어가지 않았는가. `EXPO_PUBLIC_`은 앱 번들에 그대로 포함된다 → 치명
- `.env.local`과 같은 비밀 파일이 커밋 대상에 포함되지 않았는가
- Edge Function은 비밀을 `Deno.env`로 읽고, 응답이나 로그에 노출하지 않는가

## Storage(영상, 사진)
- 버킷이 공개(public)가 아닌가. 영상과 사진은 그룹 멤버만 볼 수 있어야 한다
- Storage 정책이 경로(예: `group_id/user_id/...`)로 그룹 멤버와 업로더 본인을 확인하는가
- 서명 URL의 만료 시간이 적절한가(너무 길지 않은가)
- 업로드할 때 파일 크기, MIME 타입, 길이를 제한하는가

## 인증
- OAuth는 PKCE 흐름을 쓰는가, 리디렉트 URL이 허용 목록에 있는가
- 세션 토큰을 안전한 저장소에 두고, 로그에 남기지 않는가
- 초대 코드: 추측하기 어려운가(길이, 문자 집합), 만료되는가, 정원 검사가 원자적인가
- 클라이언트에서만 권한을 검사하고 서버(RLS, RPC)에서는 검사하지 않는 곳이 없는가

## Edge Functions와 푸시
- 함수가 호출자 JWT를 검증하거나, cron 전용 함수는 비밀 헤더 등으로 외부 호출을 막는가
- 찌르기와 알림을 남발할 수 없도록 횟수 제한(예: 같은 대상 1시간에 1회)을 서버에서 강제하는가
- 다른 그룹 사람에게 푸시를 보낼 수 없도록, 받는 사람이 같은 그룹 멤버인지 서버에서 확인하는가

## 개인정보
- `console.log`, Sentry 이벤트에 이메일, 전화번호, 토큰, 영상 URL이 남지 않는가
- 계정을 삭제하면 프로필, 기록, 영상 파일까지 함께 지워지는가(cascade와 Storage 정리)
- 앱이 실제로 수집하는 정보와 권한 문구, 개인정보처리방침의 내용이 일치하는가
