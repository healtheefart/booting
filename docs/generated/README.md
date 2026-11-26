# 자동 생성 문서

이 폴더의 파일은 손으로 고치지 않는다. 원본이 바뀌면 다시 만든다.

| 파일 | 원본 | 만드는 방법 |
|---|---|---|
| `db-schema.md` | `supabase/migrations/` | `npm run gen:db-schema`. `scripts/gen-db-schema.ts`가 PGlite에 `supabase/tests/helpers/stubs.sql`과 마이그레이션을 적용하고 public 스키마의 테이블·view(컬럼, 타입, null, 기본값, RLS 켜짐 여부, 정책 이름)와 함수 시그니처를 쓴다. Docker·Supabase CLI가 필요 없다 |

- 마이그레이션을 바꾸면 같은 작업 안에서 `npm run gen:db-schema`를 다시 돌린다(`docs/conventions.md` "마이그레이션").
- 형식 변환은 `scripts/db-schema-format.ts`(Jest 테스트 있음)에 있다.
- `src/lib/database.types.ts`(Supabase 타입)는 호스팅 프로젝트에 반영한 뒤 `npx supabase gen types typescript`로 만든다(M1 Task 14 Step 1). 호스팅 DB에 마이그레이션을 반영한 뒤 `npx supabase gen types typescript --project-id <ref> --schema public > src/lib/database.types.ts`를 돌리고(CLI 3.4는 `--linked`가 exit 1로 끝난다, #91), BOM·CRLF를 지운 뒤 `npx prettier --write src/lib/database.types.ts`로 포맷을 맞춘다. 트리거 함수는 생성 타입에 나오지 않는다. 생성 타입의 키는 이름순이라, 순서가 어긋나면 `scripts/db-generated-sync.test.ts`가 실패한다(#94).
