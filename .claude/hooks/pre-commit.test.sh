#!/usr/bin/env bash
# 실행: bash .claude/hooks/pre-commit.test.sh
# 가짜 npm/npx를 PATH 앞에 두고 pre-commit.sh가 어떤 검사를 부르는지 확인한다.
set -u
HOOK="$(cd "$(dirname "$0")" && pwd)/pre-commit.sh"
FAILS=0
pass() { echo "ok - $1"; }
fail() { echo "not ok - $1"; FAILS=$((FAILS + 1)); }

setup() {
  T="$(mktemp -d)"
  REPO="$T/repo"
  BIN="$T/bin"
  LOG="$T/calls.log"
  mkdir -p "$REPO" "$BIN"
  : > "$LOG"
  for tool in npm npx; do
    cat > "$BIN/$tool" <<EOF
#!/usr/bin/env bash
echo "$tool \$*" >> "$LOG"
for a in "\$@"; do printf '<%s>' "\$a"; done >> "$T/args.log"; echo >> "$T/args.log"
case "\$*" in
  *"\${FAIL_ON:-__none__}"*) echo "가짜 실패: \$*" >&2; exit 1 ;;
esac
exit 0
EOF
    chmod +x "$BIN/$tool"
    # Windows: verify.mjs는 npm·npx를 cmd.exe로 부르므로(확장자 없는 파일은 못 찾음) 같은 가짜를 부르는 .cmd를 둔다
    case "$(uname -s)" in
      MINGW* | MSYS* | CYGWIN*)
        printf '@"%s" "%s" %%*\r\n' "$(cygpath -w "$(command -v bash)")" "$(cygpath -w "$BIN/$tool")" > "$BIN/$tool.cmd" ;;
    esac
  done
  git -C "$REPO" init -q
  git -C "$REPO" config core.autocrlf false
  git -C "$REPO" config user.email t@example.com
  git -C "$REPO" config user.name t
}

run_hook() { # $1 = command 문자열, $2 = tool_name(기본 Bash)
  node -e 'process.stdout.write(JSON.stringify({tool_name:process.argv[1],tool_input:{command:process.argv[2]}}))' "${2:-Bash}" "$1" |
    CLAUDE_PROJECT_DIR="$REPO" PATH="$BIN:$PATH" bash "$HOOK" 2> "$T/stderr"
}

# 커밋 대상 ts 파일 하나를 스테이지한 저장소를 만든다
staged_repo() {
  setup
  echo '{}' > "$REPO/package.json"
  echo "export const a = 1;" > "$REPO/a.ts"; git -C "$REPO" add a.ts package.json
}

# (a) package.json 없음 → 통과
setup
echo "x" > "$REPO/a.ts"; git -C "$REPO" add a.ts
run_hook "git commit -m x"; code=$?
[ "$code" = 0 ] && [ ! -s "$LOG" ] && pass "package.json 없으면 통과" || fail "package.json 없으면 통과 (code=$code)"

# (b) git commit이 아닌 명령 → 검사 없이 통과
setup
echo '{}' > "$REPO/package.json"
run_hook "git status"; code=$?
[ "$code" = 0 ] && [ ! -s "$LOG" ] && pass "git commit이 아니면 검사 안 함" || fail "git commit이 아니면 검사 안 함"

# (c) typecheck 실패 → exit 2, stderr에 typecheck
setup
echo '{}' > "$REPO/package.json"
echo "const a: number = 'x';" > "$REPO/a.ts"; git -C "$REPO" add a.ts
FAIL_ON=typecheck run_hook "git commit -m x"; code=$?
[ "$code" = 2 ] && grep -q typecheck "$T/stderr" && pass "typecheck 실패 시 exit 2" || fail "typecheck 실패 시 exit 2 (code=$code)"

# (d) supabase/ 없으면 test:db 안 부름, 관련 jest는 부름 (git add는 따로 실행한 뒤 커밋)
setup
echo '{}' > "$REPO/package.json"
echo "export const a = 1;" > "$REPO/a.ts"
git -C "$REPO" add -A
run_hook "git commit -m x"; code=$?
if [ "$code" = 0 ] && ! grep -q "test:db" "$LOG" && grep -q "jest --bail --findRelatedTests" "$LOG" && grep -q "lint-staged" "$LOG"; then
  pass "supabase/ 없으면 test:db 생략"
else
  fail "supabase/ 없으면 test:db 생략 (code=$code, log: $(tr '\n' '|' < "$LOG"))"
fi

# (e) supabase/ 있으면 test:db 부름
setup
echo '{}' > "$REPO/package.json"
mkdir -p "$REPO/supabase/migrations"; echo "select 1;" > "$REPO/supabase/migrations/1.sql"
git -C "$REPO" add -A
run_hook "git commit -m x"; code=$?
[ "$code" = 0 ] && grep -q "test:db" "$LOG" && pass "supabase/ 있으면 test:db" || fail "supabase/ 있으면 test:db (code=$code)"

# (f) ts 파일이 없으면 jest 생략
setup
echo '{}' > "$REPO/package.json"
echo "# doc" > "$REPO/a.md"; git -C "$REPO" add a.md
run_hook "git commit -m x"; code=$?
[ "$code" = 0 ] && ! grep -q "jest" "$LOG" && pass "ts 없으면 jest 생략" || fail "ts 없으면 jest 생략"

# (g) git -C <dir> commit 도 잡는다
setup
echo '{}' > "$REPO/package.json"
echo "export const a = 1;" > "$REPO/a.ts"; git -C "$REPO" add a.ts
run_hook "git -C $REPO commit -m x"; code=$?
[ "$code" = 0 ] && grep -q "typecheck" "$LOG" && pass "git -C 형태도 검사" || fail "git -C 형태도 검사"

# (h) PowerShell 도구로 커밋해도 검사한다
staged_repo
run_hook "git commit -m x" PowerShell; code=$?
[ "$code" = 0 ] && grep -q "typecheck" "$LOG" && pass "PowerShell 도구 커밋도 검사" || fail "PowerShell 도구 커밋도 검사 (code=$code)"

# (i) 여러 git commit 형태를 잡는다
for form in \
  'git -c user.name=x commit -m x' \
  'git --no-pager commit -m x' \
  '(git commit -m x)' \
  'bash -c "git commit -m x"' \
  'git -C "path with space" commit -m x'; do
  staged_repo
  run_hook "$form"; code=$?
  [ "$code" = 0 ] && grep -q "typecheck" "$LOG" && pass "커밋 감지: $form" || fail "커밋 감지: $form (code=$code)"
done

# (j) 같은 명령 안의 git add + git commit, git commit -a/-am 은 막는다(PreToolUse 시점에는 스테이지가 아직 비어 있다)
for form in \
  'git add -A && git commit -m x' \
  'git add a.ts; git commit -m x' \
  'git commit -a -m x' \
  'git commit -am x' \
  'git commit --all -m x'; do
  staged_repo
  run_hook "$form"; code=$?
  if [ "$code" = 2 ] && grep -q "따로 실행하세요" "$T/stderr" && [ ! -s "$LOG" ]; then
    pass "add+commit 차단: $form"
  else
    fail "add+commit 차단: $form (code=$code)"
  fi
done

# (k) -m 메시지 안의 -a, --all 글자는 -a 로 보지 않는다
staged_repo
run_hook 'git commit -m "fix -a --all"'; code=$?
[ "$code" = 0 ] && grep -q "typecheck" "$LOG" && pass "메시지 속 -a는 무시" || fail "메시지 속 -a는 무시 (code=$code)"

# (l) 공백이 든 경로도 파일 하나로 jest에 넘긴다
setup
echo '{}' > "$REPO/package.json"
mkdir -p "$REPO/my dir"; echo "export const a = 1;" > "$REPO/my dir/a b.ts"
git -C "$REPO" add -A
run_hook "git commit -m x"; code=$?
[ "$code" = 0 ] && grep -q "<my dir/a b.ts>" "$T/args.log" && pass "공백 경로를 파일 하나로 넘김" || fail "공백 경로를 파일 하나로 넘김 (code=$code)"

# (m) heredoc·here-string 본문은 데이터라 커밋 감지에서 뺀다(문서에 적힌 "git add && git commit" 문구로 막히지 않음)
HD_BASH="$(printf "node - <<'EOF'\nconst doc = 'git add -A && git commit -m x';\nEOF")"
HD_PS="$(printf "\$t = @'\ngit commit -am x\n'@")"
for form in "$HD_BASH" "$HD_PS"; do
  staged_repo
  run_hook "$form"; code=$?
  [ "$code" = 0 ] && [ ! -s "$LOG" ] && pass "heredoc 본문 무시" || fail "heredoc 본문 무시 (code=$code)"
done

# (n) heredoc 앞뒤의 진짜 커밋은 그대로 잡는다
staged_repo
run_hook "$(printf "cat > f <<'EOF'\nhello\nEOF\ngit commit -m x")"; code=$?
[ "$code" = 0 ] && grep -q "typecheck" "$LOG" && pass "heredoc 밖 커밋은 검사" || fail "heredoc 밖 커밋은 검사 (code=$code)"

[ "$FAILS" = 0 ] && echo "모두 통과" || { echo "실패 $FAILS개"; exit 1; }
