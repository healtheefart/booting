# 품질 기준

## 1. 품질 게이트 (커밋·PR·머지)
검사 본문은 `scripts/harness/verify.mjs`(`npm run verify`) 하나다. 커밋 훅, 작업자, Codex, CI가 같은 스크립트를 부른다. 훅이 없는 환경(Codex, 사람)에서는 `npm run verify`를 직접 실행하고 모두 통과한 뒤에만 커밋한다. 아래 순서로 검사가 쌓인다. 근거는 [ADR-0020](design-docs/decisions/ADR-0020-autonomous-harness.md).

| 순서 | 위치 | 명령 | 확인하는 것 |
|---|---|---|---|
| 1 | 커밋 훅(`.claude/hooks/pre-commit.sh`, 테스트 `bash .claude/hooks/pre-commit.test.sh`) | `verify.mjs --fast --staged` | `lint-staged`(바뀐 파일만 `prettier --write`, `eslint --fix`), `tsc --noEmit`, 스테이지된 ts·tsx의 관련 jest(`--bail --findRelatedTests`), 스테이지에 `supabase/`가 있으면 test:db |
| 2 | 전체 검사(작업자의 PR 전, Codex 커밋 전, CI) | `npm run verify`(기준 브랜치는 `-- --base <ref>`, 기본 `origin/main`) | `lint`, `typecheck`, jest 전체와 커버리지 기준, test:db, `test:harness`(하네스 스크립트·훅 테스트), `security-gate`, `gate-check --final`, `risk-scan`(탐지는 실패가 아니라 `사람 확인` 줄), 테스트 없는 코드 변경 |
| 3 | PR 생성 훅(`.claude/hooks/pr-create-hook.mjs`, `gh pr create` 직전) | `security-gate --final`, `gate-check --final`, `issue-check`, `risk-scan` | `m<N>/`·`fix/` 브랜치에서만. 보안 절·커밋 순서, HUMAN-GATE 상태 표, PR 본문 `--body-file` 필수와 `## 사람 확인 필요` 절, 사람 확인·`미룸`·다음 단계로 넘길 것·후속 항목마다 이슈 번호. risk-scan 탐지는 안내만 하고 막지 않는다(머지 단계에서 막음) |
| 4 | 조정자 재검증(`scripts/harness/coordinator-check.mjs <worktree> <branch>`) | 작업자 worktree에서 verify 재실행 + 아래 항목 | `verify`, `security-gate --final --pr`, `gate-check --final --issues`(이슈가 열려 있고 ID·blocks 라벨이 맞음), `risk-scan`, PR·CI·충돌, 인계 기록, 보안 표의 테스트 이름이 코드에 있는지(표본), `fix-in` 이슈 처리, 브랜치 이름. 화면에는 항목별 한 줄, 전체 로그는 임시 파일 |
| 5 | CI(`.github/workflows/ci.yml`, PR과 main push에서만) | `verify` job(`npm run verify -- --base origin/main`), `docs-harness` job(`test:harness`, 커밋 훅 테스트, security-gate, gate-check), `secrets`(gitleaks), `audit` | 위와 같음. `npm audit --audit-level=high`는 경고만 남기고 실패시키지 않는다 |
| 6 | 머지(`scripts/harness/merge.mjs <PR>`, 조정자만, 저장소 루트에서) | 아래 "머지 조건" | 모두 만족할 때만 검사한 head 커밋으로 `gh pr merge --merge --match-head-commit` |

**머지 조건(merge.mjs).** 하나라도 어긋나면 이유를 출력하고 머지하지 않는다. 조회가 실패해도 머지하지 않는다.
1. PR이 OPEN, base `main`, draft 아님, 포크 아님
2. CI 검사가 하나 이상 있고 모두 SUCCESS·SKIPPED·NEUTRAL, `mergeStateStatus`가 CLEAN
3. 조정자 판정 코멘트 `조정자 판정(통과, <40자 sha>, YYYY-MM-DD)`의 SHA가 head와 같음
4. `needs-human` 라벨 없음, PR 본문 `## 사람 확인 필요`가 `없음`, `## 보안` 절에 `미룸` 없음
5. 변경 경로(이름 변경의 옛 경로 포함)가 거부 목록에 없음. 경로는 정규형만 받고 소문자로 비교한다(백슬래시, 제어 문자, 콜론, 절대 경로, `.`·`..`·빈 조각, 끝이 점·공백인 조각, 8.3 짧은 이름은 거부).
   - 하네스(사람이 직접 머지): `scripts/harness/**`, 모든 위치의 `.claude/`, `.github/**`, 모든 위치의 `CLAUDE.md`·`CLAUDE.local.md`·`AGENTS.md`·`AGENTS.override.md`, `.codex/`, `.mcp.json`
   - 원칙·기준: `docs/design-docs/core-beliefs.md`, `docs/product/PRD.md`, `docs/specs/*/requirements.md`, `docs/SECURITY.md`, `docs/QUALITY.md`
   - 설계: `docs/superpowers/specs/**`
   - 품질 설정: `jest.config.js`, `jest.db.config.js`, `eslint.config.*`, `tsconfig.json`, `.gitattributes`, `.lintstagedrc*`, `.prettierrc*`, `.prettierignore`, `.eslintignore`, `babel.config.js`, 그리고 `package.json`의 `scripts`·`lint-staged` 키 변경(의존성 버전만 바뀐 `package.json`은 막지 않음)
   - 심볼릭 링크(모드 120000)와 gitlink(160000)가 옛·새 어느 쪽에든 있으면 거부
6. `--human-approved`는 `pr-review` 결정 세션에서 사람이 "머지"를 정했을 때만 쓴다. 4번 대신 `사람 승인(<40자 sha>)` 코멘트가 head와 같은지 보고, 원칙·기준·설계·품질 설정 경로는 허용한다. 하네스 경로는 이 옵션으로도 머지하지 않는다(사람이 직접 머지).

**커버리지 기준.** jest 줄 커버리지 `coverageThreshold.global.lines = 98`(2026-11-25 측정 98.91%의 내림). 대상은 `src/features/**/*.ts`, `src/lib/**/*.ts`, `supabase/functions/_shared/**/*.ts`(`jest.config.js`). 기준을 낮추는 변경은 품질 설정 변경이라 사람 확인 대상이다.

**테스트 없는 코드 변경.** `src/`·`supabase/`에서 TDD 예외(`app/`, `modules/`, `components/`, 타입·설정·문서 파일)가 아닌 파일이 바뀌었는데 같은 변경(기준 브랜치 이후 커밋과 스테이지)에 테스트 파일(`*.test.ts|tsx|mjs`, `supabase/tests/`) 변경이 하나도 없으면 verify가 실패한다.

- lint 규칙의 에러 메시지에는 고치는 방법을 적는다. 에이전트가 메시지만 보고 고칠 수 있어야 한다.
- 게이트를 끄거나 우회하지 않는다(`--no-verify` 금지).
- `git add`와 `git commit`은 따로 실행한다. 한 명령에 함께 쓰거나 `git commit -a`를 쓰면 훅이 스테이지를 검사할 수 없어서 막는다.

## 2. 기능 완료 기준 (Definition of Done)
기능 하나는 아래를 모두 만족해야 완료로 본다.
1. 해당 `requirements.md`의 수락 기준을 모두 만족한다.
2. 수락 기준마다 테스트(Jest, test:db, 또는 실기기 E2E 단계)가 있다.
3. 기기 동작이 걸린 수락 기준은 실기기에서 직접 확인했다. iOS와 Android 둘 다 해당하면 둘 다 확인한다.
4. 코드 리뷰(superpowers `requesting-code-review`)에서 치명·높음 지적이 없다.
5. 관련 문서(`design.md`, `ARCHITECTURE.md`, 구현 계획, 생성 문서)가 코드와 맞는다.

## 3. 접근성 (전 연령)
- 누를 수 있는 요소에는 `accessibilityLabel`과 `accessibilityRole`을 단다.
- 터치 영역은 44pt 이상으로 한다.
- 큰 글씨 모드와 OS 글자 크기 설정에서 화면이 깨지지 않아야 한다.
- 본문 색 대비는 4.5:1 이상으로 한다.
- 문구는 쉬운 한국어로 쓰고 맞춤법을 지킨다.

## 4. 스토어 심사
- [ ] Apple 로그인 제공(4.8): 카카오·구글 로그인이 있으므로 필수
- [ ] 계정 삭제를 앱 안에서 할 수 있음(5.1.1)
- [ ] 신고·차단 기능(UGC, 1.2)
- [ ] 카메라, 마이크, 사진 저장 권한 문구를 한국어로 구체적으로 작성
- [ ] 개인정보처리방침·약관 링크(앱 안과 스토어 등록 정보)
- [ ] 카카오 로그인용 카카오 비즈 앱 전환과 키 해시 등록
- [ ] Google Play 데이터 보안 양식 작성

## 5. 성능 기준
- 하루 영상의 다음 클립이 끊김 없이 이어진다(미리 불러오기).
- 영상 플레이어와 Realtime 구독은 화면을 떠날 때 해제한다.
- 긴 목록(채팅, 기록)은 가상화한다.
- 폴링하지 않는다.
