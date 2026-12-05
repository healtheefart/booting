# 01. 로그인·프로필 — 설계
> 관련 문서: [요구사항](requirements.md) · [보안](../../SECURITY.md)

## 화면
| 경로 | 내용 | 기준 |
|---|---|---|
| `app/(auth)/login.tsx` | 카카오·구글·Apple 버튼. iOS에서만 Apple 버튼 | AUTH-R1, R2 |
| `app/(auth)/callback.tsx` | OAuth 리디렉션 수신, code 교환 | AUTH-R1, R2 |
| `app/(auth)/onboarding.tsx` | 만 14세 이상 확인, 최초 닉네임·아바타 설정(소셜 값으로 기본값 채움) | AUTH-R3, R4, R5, R11, R12 |
| `app/(modals)/settings.tsx`(모달, 깊이에 세지 않음) | 프로필 수정, 큰 글씨 모드, 알림 상태, 로그아웃, 탈퇴(08-social로 이동) | AUTH-R5, R6, R7, R9 |
| `app/_layout.tsx` | 세션 상태에 따라 `(auth)` 또는 `(tabs)`로 분기 | AUTH-R3, R8 |

코드 위치: `src/features/auth/`, `src/lib/supabase.ts`, `src/lib/push.ts`

## 데이터
**`profiles`**
| 컬럼 | 타입 | 비고 |
|---|---|---|
| `id` | uuid PK | `auth.users.id` 참조, on delete cascade |
| `nickname` | text null | 온보딩 전에는 null. `check (nickname is null or char_length(trim(nickname)) between 2 and 12)`. 그룹 안 중복 허용(unique 없음) |
| `avatar_url` | text null | Storage 경로 |
| `large_text` | boolean default false | |
| `age_confirmed_at` | timestamptz null | 만 14세 이상 확인 시각(AUTH-R11) |
| `avatar` | jsonb null | 2차 캐릭터용, 1차에는 비워 둠 |
| `activity_status` | jsonb null | `{challenge_id, captured_at}`. 05-records 트리거가 갱신, 해석은 2차 |
| `last_seen_at` | timestamptz null | 앱을 열 때 갱신(07-care를 없애 지금은 쓰는 곳이 없다, ADR-0033) |
| `created_at`, `updated_at` | timestamptz | |

- 생성: `auth.users` INSERT 트리거 `handle_new_user()`(security definer, `search_path` 고정)가 `profiles` 행을 만든다. `nickname`과 `age_confirmed_at`은 null로 두고, 둘 다 채워져야 온보딩 완료로 본다.
- 소셜 기본값: `auth.users.raw_user_meta_data`의 이름·사진(카카오 `nickname`/`profile_image`, 구글 `name`/`picture`, Apple은 첫 로그인 때만 이름)을 앱이 읽어 온보딩 폼 기본값으로 쓴다. DB에는 사용자가 저장할 때만 들어간다(AUTH-R12).
- 계정: Supabase Auth의 같은 이메일 자동 연결(identity linking)을 끈다. 제공자마다 `auth.users` 행이 따로 생긴다(AUTH-R13). 카카오 동의 항목에서 이메일은 "선택 동의"로 둔다.

**`push_tokens`** (기기별 토큰, AUTH-R7)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| `token` | text PK, check `token ~ '^Expo(nent)?PushToken\[[^\]]+\]$' and char_length(token) <= 200` | Expo push token. 같은 기기에 다른 계정이 로그인하면 user_id를 새 사용자로 바꾼다(upsert) |
| `user_id` | uuid not null | → profiles, on delete cascade. 인덱스 `(user_id)` |
| `platform` | text not null check in ('ios','android') | |
| `updated_at` | timestamptz default `app_now()` | |

- RLS: select·update·delete는 `user_id = auth.uid()`만. insert 정책은 없다(RPC로만). update는 컬럼 권한으로 `platform`만 열어 둔다. 다른 사용자는 볼 수 없다.
- 등록은 RPC `register_push_token(p_token text, p_platform text, p_previous_token text default null) returns void`(security definer)로 한다. 다른 사용자가 갖고 있던 같은 토큰이면 소유자를 본인으로 옮긴다. `p_previous_token`이 본인 소유면 그 행을 같은 호출에서 지우고, 남의 토큰이면 건드리지 않는다. 토큰 형식이 틀리거나 빈 값이거나 200자를 넘거나 platform이 ios·android가 아니면 `invalid_push_token`.
- 상한: 토큰은 200자까지, 한 사용자당 10개까지다. 등록 뒤 10개를 넘으면 `updated_at`(같으면 `token`)이 가장 오래된 것부터 지워 10개로 맞춘다. 이유: 가짜 토큰을 대량으로 등록해 Expo 발송 한도를 소진하지 못하게 한다.
- 감수한 위험: 토큰 문자열을 아는 사람은 `register_push_token`으로 소유자를 자기에게 옮길 수 있다. 기기 재설치·계정 전환을 위한 설계이고, 토큰은 RLS로 본인만 읽으므로 남의 토큰을 알아낼 경로는 막혀 있다.
- 로그아웃은 RLS delete(`delete from push_tokens where token = <이 기기 토큰>`)로 이 기기 행만 지운다(AUTH-R9).
- 오프라인이라 그 삭제가 실패하면 로그아웃은 그대로 끝내고 (사용자, 토큰)을 기기 "지울 목록"에 남긴다. 다음에 앱을 열 때(시작·앞으로 올 때) 로그인 없이 `forget_push_token(p_token, p_user_id)`로 토큰·소유자가 맞는 행만 지운다. 이 기기에서 같은 토큰을 다시 등록하면 목록에서 뺀다(#103, ADR-0026).
- 발송: Edge Function이 service_role로 `push_tokens`를 조회해 사용자의 모든 토큰으로 보낸다. Expo 응답이 `DeviceNotRegistered`면 그 행을 지운다.
- **RLS**
  - select: `id = auth.uid()`만. 같은 그룹 멤버라도 남의 `profiles` 행(`large_text`, `age_confirmed_at`, `last_seen_at`, `activity_status` 포함)은 읽지 못한다. 다른 사람은 아래 `public_profiles`로만 읽는다(AUTH-R10).
  - update: `id = auth.uid()`만
  - insert/delete: 앱에서 직접 불가(트리거와 탈퇴 RPC만)
- **토큰 노출 차단**: 토큰은 `profiles`가 아니라 `push_tokens`에 있고 RLS로 본인만 읽는다. 다른 사용자의 프로필은 view `public_profiles(id, nickname, avatar_url)`로 읽는다. 이 view는 소유자 권한(security definer)으로 `id = auth.uid() or shares_group_with(id)`인 행만 돌려준다.
- **Storage**: 버킷 `avatars`(비공개, 2MB, `image/jpeg`·`image/png`), 경로 `{user_id}/avatar.jpg`. 쓰기는 본인 폴더만, 읽기는 본인 또는 같은 그룹 멤버(`shares_group_with`, 폴더 uid 기준. 나간 멤버 포함).
- **온보딩 RPC** `complete_onboarding(nickname, avatar_url)`: 닉네임을 trim한 뒤 null이거나 2~12자가 아니면 `invalid_nickname`을 던진다(AUTH-R4).

## 흐름
1. **로그인**: 버튼 → `supabase.auth.signInWithOAuth({ provider, options: { redirectTo: 'booting://auth/callback', skipBrowserRedirect: true } })` → `expo-web-browser`로 인증 세션 열기 → 리디렉션 URL의 code를 `exchangeCodeForSession` → 세션 저장.
   - Apple(iOS): `expo-apple-authentication`으로 identity token을 받아 `signInWithIdToken`.
   - 카카오: Supabase 기본 제공자 `kakao`.
   - code 중복 교환 방지: 처리 중인 code를 메모리에 두고, 같은 code가 다시 오면 무시한다.
2. **세션 저장**: Supabase 클라이언트 `auth.storage`에 `expo-secure-store` 어댑터를 쓴다. `autoRefreshToken: true`이고, AppState가 active일 때만 갱신을 돈다.
3. **분기**: `_layout`에서 세션이 없으면 `(auth)/login`, 세션은 있는데 온보딩 전이면 `(auth)/onboarding`, 아니면 `(tabs)`.
4. **푸시 토큰**: 온보딩이 끝난 뒤 권한을 요청한다 → `getExpoPushTokenAsync({ projectId })` → 로컬에 저장한 값과 다르면 `register_push_token` 호출(이전 토큰 행은 같은 호출에서 지움).
5. **로그아웃**: `push_tokens`에서 이 기기 토큰 행 삭제 → `supabase.auth.signOut()` → `queryClient.clear()` → Zustand 스토어 초기화 → 업로드 대기열 정리(올리지 못한 기록을 버릴지는 미정 질문과 연결) → `(auth)/login`.

## 엣지 케이스
- 브라우저 인증 중 앱이 백그라운드에서 종료되면, 콜드 스타트 딥링크로 code가 들어온다. `callback` 화면이 초기 URL도 처리해야 한다.
- Android에서 카카오톡 앱이 설치돼 있지 않으면 웹 로그인으로 넘어간다.
- 오프라인에서 앱을 열면 세션 갱신이 실패한다. 이때는 네트워크 오류로 보고 세션을 지우지 않는다. 인증 오류(토큰 무효)일 때만 지운다(AUTH-R8).
- 로그아웃 중 네트워크가 끊겨 토큰 행 삭제가 실패해도 로컬 로그아웃은 끝낸다. 다음에 같은 기기로 누가 로그인하면 `register_push_token`이 소유자를 바꾼다.
- 같은 기기에서 다른 계정으로 로그인하면 이전 계정 알림이 오면 안 된다. 토큰이 PK이고 소유자를 옮기므로 한 기기 토큰은 항상 한 사용자에게만 속한다.
- 한 사용자가 폰과 태블릿을 쓰면 두 기기 모두 알림을 받는다. 한 기기에서 로그아웃해도 다른 기기는 계속 받는다.
- Apple은 이름을 첫 로그인 때만 준다. 그때 못 받으면 닉네임 칸은 빈칸이다.
- 소셜 닉네임이 1자이거나 12자를 넘으면 기본값으로 쓰지 않고 빈칸으로 둔다(AUTH-R12).
- 카카오와 구글을 둘 다 써 본 사람은 계정이 두 개가 된다. 어느 그룹이 어느 계정에 있는지 헷갈릴 수 있으므로 설정 화면에 로그인 제공자를 표시한다(AUTH-R13).

## 테스트
| 대상 | 방법 | 기준 |
|---|---|---|
| 닉네임 정규화·검증(zod 스키마, 2~12자) | Jest | AUTH-R4 |
| 소셜 메타데이터 → 온보딩 기본값(규칙에 안 맞으면 빈칸) | Jest | AUTH-R12 |
| 온보딩 완료 판정(닉네임 + 만 14세 확인) | Jest | AUTH-R3, R11 |
| 세션 분기 로직(세션/온보딩 상태 → 경로) | Jest | AUTH-R3, R8 |
| 오류 종류에 따른 세션 삭제 여부 | Jest | AUTH-R8 |
| code 중복 교환 방지 | Jest | AUTH-R2 |
| `handle_new_user` 트리거, 닉네임 check 제약(1자·13자 거부) | pgTAP (`test:db`) | AUTH-R3, R4 |
| `push_tokens` RLS(본인만), `register_push_token` 소유자 이전, 한 사용자 여러 토큰 | pgTAP (`test:db`) | AUTH-R7, R10 |
| `profiles` RLS: 본인만 수정, 다른 그룹 사용자 조회 불가 | pgTAP (`test:db`) | AUTH-R10 |
| 카카오·구글·Apple 실제 로그인, 재실행 시 세션 유지, 로그아웃 | 기기 E2E (iOS, Android) | AUTH-R1, R7, R8, R9 |
| 한 계정 두 기기 푸시 수신, 한 기기 로그아웃 후 다른 기기만 수신 | 기기 E2E | AUTH-R7, R9 |
| 같은 이메일 카카오·구글 로그인 시 별개 계정 | 기기 E2E | AUTH-R13 |
| 큰 글씨 모드 즉시 반영 | 기기 E2E | AUTH-R6 |
