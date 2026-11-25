# 자동 생성 문서

이 폴더의 파일은 손으로 고치지 않는다. 원본이 바뀌면 다시 만든다.

| 파일 | 원본 | 만드는 방법 |
|---|---|---|
| `db-schema.md` | `supabase/migrations/` | `npm run gen:db-schema`. `scripts/gen-db-schema.ts`가 PGlite에 `supabase/tests/helpers/stubs.sql`과 마이그레이션을 적용하고 public 스키마의 테이블·view(컬럼, 타입, null, 기본값, RLS 켜짐 여부, 정책 이름)와 함수 시그니처를 쓴다. Docker·Supabase CLI가 필요 없다 |

- 마이그레이션을 바꾸면 같은 작업 안에서 `npm run gen:db-schema`를 다시 돌린다(`docs/conventions.md` "마이그레이션").
- 형식 변환은 `scripts/db-schema-format.ts`(Jest 테스트 있음)에 있다.
- `src/lib/database.types.ts`(Supabase 타입)는 호스팅 프로젝트에서 `npx supabase gen types typescript --project-id <ref> --schema public`으로 만든다(M1 Task 14 Step 1, 손으로 고치지 않는다). 호스팅 DB 기준이라 저장소 마이그레이션과 다를 수 있다(2026-11-25 생성분에는 M1 `000007`·`000008`과 M4 `3xx`가 없고, `2xx`는 M3 머지 전에 올린 버전이다, #33·#39·#51). 호스팅이 저장소와 맞춰지면 다시 만들고 그때 클라이언트에 `Database` 제네릭을 붙인다.
