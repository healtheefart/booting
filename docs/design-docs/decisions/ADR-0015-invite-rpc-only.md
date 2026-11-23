# ADR-0015: 초대 코드는 create_invite RPC로만 만든다

- 상태: 확정
- 날짜: 2026-11-23

## 맥락
02-groups 설계의 RLS 표는 `group_invites`에 멤버가 직접 INSERT할 수 있다고 적었다. 그러면 앱을 거치지 않고 API를 바로 부르는 멤버가 만료일(`expires_at`)과 코드를 마음대로 넣을 수 있다. 만료가 100년 뒤인 코드나 `aaaa` 같은 추측하기 쉬운 코드를 만들 수 있어서, GRP-R4(7일 후 만료)와 SECURITY.md의 "7일 만료를 DB에서 확인"이 깨진다.

## 결정
- `group_invites`에는 INSERT 정책을 두지 않는다. 초대 코드는 security definer RPC `create_invite(gid)`로만 만든다. 이 함수가 멤버인지 확인하고, 무작위 코드와 `expires_at = now() + 7일`을 DB가 정한다.
- select(멤버)와 delete(만든 사람) 정책은 설계대로 둔다.

## 이유
- 사용자 승인(2026-11-23).
- 앱은 원래 `create_invite`만 부르므로 사용자가 느끼는 차이가 없다. 핵심 원칙 7번(DB가 최종 판정한다)과 맞는다.

## 결과
- `supabase/migrations/20261123000003_groups.sql`에 INSERT 정책이 없다. `supabase/tests/groups.test.ts`가 직접 INSERT 거부를 확인한다.
- 02-groups 설계 RLS 표를 "RPC만"으로 고쳤다.
