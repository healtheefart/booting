# 부팅(Booting)

떨어져 사는 가족, 친구, 애인이 그룹(방) 하나에서 **짧은 영상 기록 챌린지**, **챌린지 알림**, **채팅**을 함께 하는 모바일 앱이다. Expo(React Native, TypeScript)와 Supabase로 만들었고, iOS와 Android를 함께 대상으로 한다.

- 기획서: [PRD.md](PRD.md) · DB 설계: [db.md](db.md) · AI 작업 설명서: [CLAUDE.md](CLAUDE.md) · 프롬프트 기록: [prompts/](prompts/) · 위임 로그: [docs/위임로그/](docs/위임로그/)
- 형태: 개인 프로젝트 (이하정, 개발)

## 설치해서 써 보기 (배포)
- **Android 설치 링크(EAS 내부 배포, `preview` 프로필):** https://expo.dev/accounts/healtheefart/projects/booting/builds/11652730-99f3-4b06-b366-a3f3c8bc566e
- **APK 직접 내려받기:** https://expo.dev/artifacts/eas/JU1Z2wPo7b_515PCjGR2xHQ7FuYRugmE8xH0mp43_C0.apk
- Android 휴대폰에서 링크를 열고 "Install"을 눌러 APK를 내려받아 설치한다. 처음이면 "출처를 알 수 없는 앱 설치"를 허용해야 한다.
- 이 빌드는 구글 로그인으로 쓰도록 설정했다. 카카오 로그인과 초대 링크 웹 페이지는 키와 도메인을 아직 정하지 않아 동작하지 않는다.
- iOS는 기기 등록이 필요한 내부 배포라 공개 링크를 두지 않았다.
- 스토어에는 아직 출시하지 않았다. 출시 전 실기기 확인과 심사는 사람이 하는 단계로 남아 있다.

## 실행 방법

### 1) 서버 없이 테스트만 돌리기 (가장 쉬움)
Docker나 Supabase 계정 없이 된다. DB 테스트는 PGlite(브라우저·Node용 Postgres)로 돌린다.

```bash
# Node 24 (.nvmrc). nvm을 쓰면 nvm use
npm ci                 # 의존성 설치 (postinstall에서 patch-package 적용)
npm test               # 앱 로직 테스트 (jest)
npm run test:db        # DB 테스트: 마이그레이션·RLS·트리거 (PGlite)
npm run verify         # 전체 품질 게이트: lint, typecheck, jest·커버리지, test:db, 하네스 테스트, 보안 검사
```

### 2) 앱을 직접 빌드해서 돌리기
영상 합치기 네이티브 모듈(`modules/clip-merger`)이 있어서 Expo Go로는 돌아가지 않는다. 개발 빌드(dev client)가 필요하다.

1. 저장소 루트에 `.env`를 만들고 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_WEB_ORIGIN`, `EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY`, `EXPO_PUBLIC_SENTRY_DSN` 값을 채운다(`.env`가 이름에 들어간 파일은 git에 올리지 않는다). 앱에는 공개해도 되는 publishable(anon) 키만 넣는다. `service_role` 키는 넣지 않는다([SECURITY.md](docs/SECURITY.md)).
2. [Supabase](https://supabase.com) 무료 프로젝트를 만들고 마이그레이션을 반영한다.
   ```bash
   npx supabase link --project-ref <프로젝트 ref>
   npx supabase db push --include-all
   npx supabase functions deploy send-push
   npx supabase functions deploy purge-storage
   ```
   푸시 발송과 정리 작업에 필요한 시크릿과 pg_cron 설정은 [docs/SECURITY.md](docs/SECURITY.md)와 각 단계 계획(`docs/superpowers/plans/`)의 사람 단계를 따른다.
3. Android 기기나 에뮬레이터를 연결하고 실행한다.
   ```bash
   npx expo run:android      # Android SDK 필요
   # 또는 클라우드 빌드: npx eas-cli build --profile development -p android
   ```
4. 구글·카카오·Apple 로그인은 각 개발자 콘솔에 앱을 등록해야 동작한다. 콘솔 작업은 사람이 한다.

## 고른 메뉴 (2개)
| 맡은 사람 | 메뉴 | 어디에 썼나 |
|---|---|---|
| 이하정 | **Supabase DB** | 그룹·챌린지·기록 데이터 저장. 모든 테이블에 RLS("같은 그룹 멤버만"), 기록 제한·입력 검증·`day_key` 계산은 DB 트리거가 최종 판정. 마이그레이션 38개, PGlite DB 테스트 → [db.md](db.md) |
| 이하정 | **서브에이전트 · 훅 · 스킬** | 서브에이전트: `security-reviewer`(읽기 전용 보안 검토). 훅: 커밋 전 품질 게이트(`.claude/hooks/pre-commit.sh`), 하네스 파일 보호(`guard-harness.mjs`), PR 생성 전 검사(`pr-create-hook.mjs`). 스킬: 조정자(`main-session`), 버그 분류(`bug-triage`), 보안 검토 절차(`plan-security`), 후속 이슈(`followup`), 계획 연쇄 갱신(`plan-cascade`) → `.claude/` |

## AI 사용 지도
| 부분 | 만든 도구 | 쓴 프롬프트 · 스킬 | 사람이 결정한 것 |
|---|---|---|---|
| 기획 · 설계 (PRD, 스펙, 재시작 설계) | Claude Code | `superpowers:brainstorming`, `superpowers:writing-plans` | 핵심 원칙([core-beliefs](docs/design-docs/core-beliefs.md)), 범위 밖 기능, 기본값(그룹 30명, 하루 30개, 새벽 4시 기준 등), 계획 승인 |
| 단계 구현 M1~M5 | Claude Code 작업자 세션(Orca) | `/main-session` 조정자, 작업자 지시 `scripts/harness/worker-spec.md`, `superpowers:test-driven-development` | 결정 이슈에 대한 답(스펙에 없는 동작·문구·보관 기간), 하네스 PR 머지 |
| DB · RLS · 보안 | Claude Code + `security-reviewer` 서브에이전트 | `plan-security` 스킬(구현 전 review, 구현 후 report) | 보안 경계 변경, `미룸` 판정, 정책 값 |
| 품질 검사 | 커밋 훅 + `npm run verify` | `pre-commit.sh`, `verify.mjs`, `risk-scan.mjs` | 검사 기준([QUALITY.md](docs/QUALITY.md)), 우회 금지(`--no-verify` 금지) |
| 버그 처리 | 버그 세션 | `bug-triage` 스킬, `scripts/harness/bug-spec.md` | 증상 보고, 고칠지 미룰지 판정 |
| 외부 콘솔(Supabase, Expo, 스토어) | 사람 | `console-ops` 스킬(수칙만) | 로그인, 키 발급, 결제·약관 동의 — 모두 사람이 직접 |
| 실기기 확인 · Mac 빌드 | 사람 | 계획의 `[HUMAN-GATE: device\|mac]` | 실제로 되는지 눈으로 확인 |

프롬프트를 어떻게 바꿨는지는 [prompts/](prompts/)에, AI에게 무엇을 맡기고 무엇을 직접 했는지는 [docs/위임로그/이하정.md](docs/위임로그/이하정.md)에 있다.

## 수치로 확인
사용자 테스트는 따로 하지 않았다. 대신 **AI 하네스(작업 방식)를 바꾸기 전과 후**를 git 기록으로 비교했다. 아래 값은 모두 저장소에서 다시 셀 수 있다.

| 구간 | 기간 | 작업 방식 |
|---|---|---|
| v1 이전 하네스 | 11-10 ~ 11-23 (14일) | 기획 단계. 문서·스펙·기능 목록(`feature_list.json`)을 만들고, 앱 코드는 쓰지 않았다. 태그 `legacy-harness` |
| v2 superpowers | 11-23 ~ 11-24 (약 2일) | 설계 → 계획 → TDD 흐름. 사람이 세션마다 지시 ([ADR-0010](docs/design-docs/decisions/ADR-0010-superpowers-workflow.md)) |
| v3 자율 하네스 | 11-25 ~ 12-01 (7일) | 조정자가 작업자를 띄우고 판정·머지. 사람은 결정·승인만 ([ADR-0020](docs/design-docs/decisions/ADR-0020-autonomous-harness.md)) |

| 지표 | v1 | v2 끝 | v3 끝 | 세는 방법 |
|---|---|---|---|---|
| **하루 평균 main 머지 PR** | 0 | 0.5개 (1개/2일) | **6.3개** (44개/7일) | `git log --first-parent --merges --format=%ad --date=short d2ef39b..5b74a8c` |
| 테스트 케이스 수 | 0 | 492 | **2145** | 구간 끝 커밋의 `*.test.(ts\|tsx\|js\|mjs)`에서 `it(`·`test(` 줄 수 |
| 테스트 파일 수 | 0 | 50 | 261 | 같은 커밋의 `*.test.*` 파일 수 |
| 마이그레이션 | 0 | 9 | 38 | `supabase/migrations/*.sql` |
| 기능 통과 | 115개 중 0개 | - | - | `git show legacy-harness:harness/feature_list.json` |

**주 비교는 v2 → v3다.** 둘 다 구현 단계라서 비교할 수 있다. v1은 기획 단계라 숫자가 0인 것은 당연하고, 참고로만 둔다.

**해석:** v2에서는 사람이 세션마다 다음 일을 지시하고 결과를 확인했다. v3에서는 만드는 쪽(작업자)과 판정하는 쪽(조정자, 커밋 훅, 머지 조건)을 나눴다. 사람은 결정 이슈와 승인에만 들어가게 했다. 그 결과 하루 머지 PR이 0.5개에서 6.3개로 늘었고, 테스트 케이스는 492개에서 2145개로 늘었다. 속도만 빨라진 것은 아니다. v3의 머지 조건에는 CI 품질 게이트(`npm run verify`) 통과와 조정자 재검증이 들어 있다([QUALITY.md 1장](docs/QUALITY.md)).

**한계:**
- v1은 기획 단계라 앱 코드를 쓰지 말라는 지시가 있었다. v1 → v3 차이는 하네스 효과가 아니라 단계 차이다.
- v2는 2일뿐이고, PR 크기도 다르다. #1은 M1 Task 1~13을 묶은 큰 PR이다.
- 테스트 케이스 수는 정규식으로 센 근사치이고, 하네스 스크립트 테스트가 섞여 있다.

**v3 사람 개입 현황(비교 대상 없음):**
- 머지된 PR 45개 중 24개가 `needs-human`으로 사람 확인을 거쳤다.
- 조정자 판정 43건 중 31건은 risk-scan이 사람 확인으로 돌렸다.
- 사람 일(`human-gate`) 이슈는 45건이고, 미룬 결정(`decision-deferred`) 이슈는 33건이다.

## 안정성: 막는 것
규칙은 앱이 아니라 **DB가 최종 판정**한다(core-beliefs 7). 아래는 모두 자동 테스트로 확인한다.

| 범주 | 막는 것 | 테스트 |
|---|---|---|
| 이상 입력 | 채팅 빈 문자열·공백만·1001자 거부 | `supabase/tests/chat.test.ts` — CHAT-R1 |
| 이상 입력 | 예산 음수, 101자 텍스트 거부 | `supabase/tests/records.test.ts` — CHL-R18 |
| 실패 · 중복 | 같은 기록을 두 번 올려도 기록 1건·소식 1건 | `supabase/tests/records.test.ts` — REC-R6 |
| 실패 · 재시도 | 오프라인 업로드 대기열, 10회 실패하면 멈춤 표시 후 다시 시도 | `src/lib/upload-queue/queue.test.ts` — REC-R14 |
| 빈 화면 | 로딩·실패·빈 상태를 전체 화면으로 안내 | `src/features/my-records/screen-state.test.ts` — MY-R2 |
| 민감정보 | 다른 그룹 사용자는 기록 0행(RLS) | `supabase/tests/records.test.ts` — REC-R11 |
| 민감정보 | 오류 보고(Sentry)에서 개인정보 키의 값 제거 | `src/lib/sentry/scrub.test.ts` |
| 기록은 진짜 | 기록 화면에서 갤러리 선택 모듈 import 금지(lint) | `scripts/lint-rules.test.ts` — CORE-3 |

비밀 키는 앱에 넣지 않는다. 앱에는 publishable 키만 두고, `service_role` 키는 Edge Function에서만 쓴다. CI에서 gitleaks로 비밀값을 검사한다.

## 문서 지도
| 알고 싶은 것 | 문서 |
|---|---|
| 무엇을 왜 만드나 | [PRD.md](PRD.md), 원본 [docs/product/PRD.md](docs/product/PRD.md) |
| 지켜야 할 원칙 | [docs/design-docs/core-beliefs.md](docs/design-docs/core-beliefs.md) |
| 폴더 구조와 데이터 흐름 | [ARCHITECTURE.md](ARCHITECTURE.md) |
| 기능별 수락 기준 | [docs/specs/](docs/specs/README.md) |
| 왜 이렇게 결정했나 (ADR) | [docs/design-docs/decisions/](docs/design-docs/decisions/README.md) |
| 보안 · 품질 기준 | [docs/SECURITY.md](docs/SECURITY.md), [docs/QUALITY.md](docs/QUALITY.md) |
| 단계별 구현 계획과 진행 기록 | [docs/superpowers/plans/](docs/superpowers/plans/) |
