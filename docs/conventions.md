# 코딩·테스트·커밋 규칙

> 상태: 초안. 1주차에 ESLint, Prettier, tsconfig를 만들 때 이 문서와 맞춘다. 기계로 강제할 수 있는 규칙은 lint 설정에 넣고, 여기에는 이유만 남긴다.

## TypeScript
- `strict: true`를 쓴다. `any`는 쓰지 않고, 꼭 필요하면 `unknown`을 쓴 뒤 좁힌다.
- Supabase 타입은 `supabase gen types`로 만든 파일을 쓴다. 손으로 쓰지 않는다.
- 외부 입력(API 응답, 딥링크, 푸시 payload)은 zod로 검증한 뒤 쓴다.

## 이름
- 파일: 컴포넌트는 `PascalCase.tsx`, 그 밖에는 `kebab-case.ts`.
- 훅: `useXxx`. 쿼리 훅은 `useXxxQuery`, 뮤테이션 훅은 `useXxxMutation`.
- DB: 테이블과 컬럼은 `snake_case`, 테이블 이름은 복수형(`records`).
- 용어는 [glossary.md](product/glossary.md)를 따른다.

## 구조
- 의존 방향과 폴더 책임은 [ARCHITECTURE.md](../ARCHITECTURE.md)를 따른다.
- TanStack Query 키는 기능별 `queryKeys.ts` 한곳에서 만든다. 뮤테이션 뒤 무효화할 키를 함께 적는다.
- 화면 문구는 한국어로 쓰고, 한 파일(`src/lib/strings` 또는 기능별 `strings.ts`)에 모은다.

## 에러 처리
- 사용자에게는 무엇을 하면 되는지 알려 주는 한국어 메시지를 보여 준다(예: "인터넷 연결을 확인한 뒤 다시 시도해 주세요").
- 예상하지 못한 에러는 Sentry로 보낸다. 개인정보(영상 경로, 입력값, 토큰)는 보내지 않는다.
- 빈 `catch`를 쓰지 않는다.

## 테스트
| 대상 | 도구 | 위치 |
|---|---|---|
| 순수 로직(day_key, 폼 스키마 생성, 진행률 계산) | Jest | 해당 파일 옆 `*.test.ts` |
| 스키마, RLS, 트리거, RPC | PGlite 또는 pgTAP(`test:db`) | `supabase/tests/` |
| 기기 동작(카메라, 푸시, 합치기) | 실기기 수동 E2E | `harness/feature_list.json`의 steps |

- 테스트 이름에는 수락 기준 ID를 넣는다. 예: `it('REC-R5: 3:59 촬영은 전날 day_key', ...)`
- RLS 테스트는 "다른 그룹 사용자로는 읽기·쓰기 불가"를 테이블마다 반드시 넣는다.
- 테스트를 지우거나 기준을 낮춰서 통과시키지 않는다.

## 마이그레이션
- 한 번 적용한 마이그레이션 파일은 고치지 않고 새 파일을 추가한다.
- 테이블을 만들 때는 같은 마이그레이션 안에서 RLS를 켜고 정책을 만든다.
- 바꾼 뒤에는 `docs/generated/db-schema.md`를 다시 만든다.

## 커밋
- 기능 하나 또는 작업 하나에 커밋 하나를 만든다.
- 메시지 형식: `<type>(<scope>): <요약>`. type은 `feat|fix|refactor|test|docs|chore`이고, scope는 기능 폴더 이름이다. 본문에 수락 기준 ID를 적는다.
  - 예: `feat(records): 촬영 2초 미만 폐기와 5초 자동 정지 (REC-R2, REC-R3)`
- 사용자가 요청하기 전에는 커밋하지 않는다.
