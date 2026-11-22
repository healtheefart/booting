#!/bin/bash
# TDD Guard Hook — PreToolUse[Edit|Write]
# 구현 코드를 작성하려 할 때, 해당 모듈의 테스트 파일이 먼저 존재하는지 체크.
# 테스트 없이 구현 코드를 작성하려 하면 차단.
# 원본: https://github.com/jha0313/demo-project/blob/main/.claude/hooks/tdd-guard.sh
# 부팅 적용 변경: jq 대신 node로 JSON 파싱, Windows 경로(\) 정규화,
#                 프로젝트 기준 상대 경로로 판정, Next.js 예외 → Expo 구조(app/, modules/) 예외.

INPUT=$(cat)
FILE_PATH=$(printf '%s' "$INPUT" | node -e '
let s = "";
process.stdin.on("data", (c) => (s += c));
process.stdin.on("end", () => {
  try {
    const p = JSON.parse(s)?.tool_input?.file_path;
    process.stdout.write(typeof p === "string" ? p : "");
  } catch (e) {
    process.stdout.write("");
  }
});
')

# 파일 경로가 없으면 통과
if [ -z "$FILE_PATH" ]; then
  exit 0
fi

# Windows 경로 구분자 정규화
FILE_PATH=$(printf '%s' "$FILE_PATH" | tr '\\' '/')
PROJECT_ROOT=$(printf '%s' "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}" | tr '\\' '/')

# 프로젝트 기준 상대 경로(패턴 판정용). 대소문자 차이(c:/ vs C:/)를 감안해 비교한다.
LOWER_FILE=$(printf '%s' "$FILE_PATH" | tr '[:upper:]' '[:lower:]')
LOWER_ROOT=$(printf '%s' "$PROJECT_ROOT" | tr '[:upper:]' '[:lower:]')
case "$LOWER_FILE" in
  "$LOWER_ROOT"/*) REL_PATH="${FILE_PATH:${#PROJECT_ROOT}+1}" ;;
  *) REL_PATH="$FILE_PATH" ;;
esac
REL_PATH="/${REL_PATH#/}"

# 테스트 파일 자체를 수정하는 건 허용
case "$REL_PATH" in
  *test*|*spec*|*.test.*|*.spec.*|*__tests__*)
    exit 0
    ;;
esac

# 설정/문서/스타일 파일은 테스트 불필요 — 허용
case "$REL_PATH" in
  *.json|*.css|*.scss|*.md|*.yml|*.yaml|*.env*|*.config.*|*tsconfig*|*.sql|*.sh)
    exit 0
    ;;
esac

# types/ 폴더와 타입 선언은 테스트 불필요 — 허용
case "$REL_PATH" in
  */types/*|*/types.ts|*.d.ts)
    exit 0
    ;;
esac

# Expo Router 라우트(app/)는 화면 배치와 내비게이션만 담당 — 허용 (ARCHITECTURE.md)
# Expo 네이티브 모듈(modules/)은 실기기 E2E로 검증 — 허용
case "$REL_PATH" in
  /app/*|/modules/*)
    exit 0
    ;;
esac

# components/ 는 presentation 레이어(비즈니스 로직 없음) — 유닛 테스트 대상 외, 허용.
# 로직은 lib/·features/ 에 두고 거기서 TDD를 강제한다.
case "$REL_PATH" in
  */components/*)
    exit 0
    ;;
esac

# 소스 파일이면 테스트 파일 존재 여부 확인
case "$REL_PATH" in
  *.ts|*.tsx|*.js|*.jsx)
    DIR=$(dirname "$FILE_PATH")
    BASENAME=$(basename "$FILE_PATH" | sed -E 's/\.(ts|tsx|js|jsx)$//')

    TEST_FOUND=false

    # 같은 폴더에 .test / .spec 파일
    for EXT in ts tsx js jsx; do
      if [ -f "${DIR}/${BASENAME}.test.${EXT}" ] || [ -f "${DIR}/${BASENAME}.spec.${EXT}" ]; then
        TEST_FOUND=true
        break
      fi
    done

    # __tests__ 폴더
    if [ "$TEST_FOUND" = false ]; then
      PARENT=$(dirname "$DIR")
      for EXT in ts tsx js jsx; do
        if [ -f "${PARENT}/__tests__/${BASENAME}.test.${EXT}" ] || [ -f "${DIR}/__tests__/${BASENAME}.test.${EXT}" ]; then
          TEST_FOUND=true
          break
        fi
      done
    fi

    # src/__tests__/ 루트 테스트 폴더
    if [ "$TEST_FOUND" = false ]; then
      for EXT in ts tsx js jsx; do
        if [ -f "${PROJECT_ROOT}/src/__tests__/${BASENAME}.test.${EXT}" ]; then
          TEST_FOUND=true
          break
        fi
      done
    fi

    if [ "$TEST_FOUND" = false ]; then
      cat << EOF
{
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": "TDD GUARD: '${BASENAME}'에 대한 테스트 파일이 존재하지 않습니다. 구현 코드를 작성하기 전에 테스트를 먼저 작성하세요. (테스트 파일 예: ${BASENAME}.test.ts)"
  }
}
EOF
    fi
    ;;
esac

exit 0
