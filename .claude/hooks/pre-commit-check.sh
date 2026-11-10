#!/bin/sh
# 부팅 pre-commit 검사 (Claude Code PreToolUse 훅)
# Claude가 Bash로 `git commit`을 실행하기 직전에 lint → 타입 검사 → 테스트 → DB 테스트를 차례로 돌린다.
# 하나라도 실패하면 exit 2로 커밋을 막고, 실패 내용을 stderr로 Claude에게 돌려준다.
# 각 단계는 package.json에 해당 스크립트가 있을 때만 실행한다(없으면 건너뜀).
# 등록 위치: .claude/settings.json 의 hooks.PreToolUse

input=$(cat)

# git commit 명령이 아니면 아무것도 하지 않는다(settings.json의 if 조건을 한 번 더 확인).
if ! printf '%s' "$input" | grep -Eq 'git( +-C +[^ ]+)? +commit'; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

# 아직 앱 프로젝트가 없으면 검사할 것이 없다.
if [ ! -f package.json ]; then
  exit 0
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "❌ npm을 찾을 수 없어 커밋 전 검사를 할 수 없습니다. Node.js 설치를 확인해 주세요." >&2
  exit 2
fi

has_script() {
  node -e "const s=require('./package.json').scripts||{};process.exit(s[process.argv[1]]?0:1)" "$1"
}

run_step() {
  script=$1
  label=$2

  if ! has_script "$script"; then
    return 0
  fi

  if npm run --silent "$script" >/tmp/booting-precommit.$$ 2>&1; then
    rm -f /tmp/booting-precommit.$$
    return 0
  fi

  {
    echo "❌ 커밋 전 검사 실패: [$label] npm run $script"
    echo "----- 출력 (마지막 80줄) -----"
    tail -n 80 /tmp/booting-precommit.$$
    echo "------------------------------"
    echo "오류를 고친 뒤 다시 커밋하세요. 검사를 건너뛰려고 훅을 끄거나 우회하지 마세요."
  } >&2
  rm -f /tmp/booting-precommit.$$
  exit 2
}

run_step "lint:staged" "lint"
run_step "typecheck" "타입 검사"
run_step "test" "테스트"
run_step "test:db" "DB 테스트"

exit 0
