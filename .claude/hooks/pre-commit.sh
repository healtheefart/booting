#!/usr/bin/env bash
# Claude 커밋 훅: Bash·PowerShell 도구로 `git commit`을 하기 직전에 품질 게이트(docs/QUALITY.md 1장)를 돌린다.
# 실패하면 exit 2로 커밋을 막고, 실패 출력을 stderr로 Claude에게 돌려준다.
# Windows Git Bash와 macOS bash 3.2에서 모두 돌아가야 한다(배열·mapfile 쓰지 않음).
set -u

INPUT="$(cat)"
# 명령을 읽어 분류한다: none(커밋 아님) | commit | combined(같은 명령 안의 git add + commit, 또는 commit -a/--all)
# 오탐(예: echo git commit)은 허용한다. 검사가 한 번 더 도는 것이 놓치는 것보다 낫다.
KIND="$(printf '%s' "$INPUT" | node -e '
let s = "";
process.stdin.on("data", (d) => (s += d)).on("end", () => {
  let cmd = "";
  try { cmd = String(JSON.parse(s).tool_input?.command ?? ""); } catch {}
  // heredoc(<<EOF ... EOF)과 PowerShell here-string(@'...'@, @"..."@) 본문은 데이터라 감지에서 뺀다
  cmd = cmd
    .replace(/<<-?[ \t]*(["\x27]?)([A-Za-z_][\w-]*)\1[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\r?\n|$)/g, "<<HEREDOC")
    .replace(/@(["\x27])\r?\n[\s\S]*?\r?\n\1@/g, "@HERESTRING@");
  const pre = String.raw`(?:^|[;&|(\s"\x27\x60])`;
  const arg = String.raw`(?:"[^"]*"|\x27[^\x27]*\x27|\S+)`;
  const opts = String.raw`(?:\s+(?:-[cC]\s+${arg}|--(?:git-dir|work-tree|namespace|exec-path|super-prefix|config-env)\s+${arg}|-{1,2}[A-Za-z][\w-]*(?:=\S*)?))*`;
  const end = String.raw`(?=$|[\s"\x27;&|)\x60])`;
  const commitRe = new RegExp(pre + "git" + opts + String.raw`\s+commit` + end, "g");
  const addRe = new RegExp(pre + "git" + opts + String.raw`\s+add` + end);
  const matches = [...cmd.matchAll(commitRe)];
  if (!matches.length) return process.stdout.write("none");
  if (addRe.test(cmd)) return process.stdout.write("combined");
  // commit 뒤 인자를 따옴표를 지키며 나눠 -a/--all을 찾는다(메시지 속 글자는 무시)
  for (const m of matches) {
    const rest = cmd.slice(m.index + m[0].length);
    const tokens = [];
    let cur = "", q = null, i = 0;
    for (; i < rest.length; i++) {
      const c = rest[i];
      if (q) { if (c === q) q = null; else cur += c; continue; }
      if (c === "\"" || c === "\x27") { q = c; continue; }
      if (/[;&|)\n]/.test(c)) break;
      if (/\s/.test(c)) { if (cur) tokens.push(cur); cur = ""; continue; }
      cur += c;
    }
    if (cur) tokens.push(cur);
    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      if (tok === "--") break;
      if (tok === "--all") return process.stdout.write("combined");
      if (/^--(message|file|reuse-message|reedit-message|template|author|date|cleanup|fixup|squash|trailer)$/.test(tok)) { t++; continue; }
      if (/^-[A-Za-z]+$/.test(tok)) {
        for (const ch of tok.slice(1)) {
          if (ch === "a") return process.stdout.write("combined");
          if ("mFcCt".includes(ch)) { if (tok.endsWith(ch)) t++; break; }
        }
      }
    }
  }
  process.stdout.write("commit");
});')"

[ "$KIND" = none ] && exit 0
[ -n "$KIND" ] || exit 0

ROOT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
cd "$ROOT" || exit 0

# 코드 시작 전(package.json 없음)이면 통과
[ -f package.json ] || exit 0

if [ "$KIND" = combined ]; then
  # PreToolUse는 `git add`보다 먼저 돌아 스테이지가 비어 있으므로 검사할 수 없다.
  echo "[커밋 훅] \`git add\`와 \`git commit\`을 따로 실행하세요(커밋 훅이 스테이지된 파일을 검사합니다). \`git commit -a\`/\`-am\`/\`--all\`도 쓰지 말고 먼저 \`git add\`하세요." >&2
  exit 2
fi

OUT="$(mktemp)"
STAGED_Z="$(mktemp)"
TS_Z="$(mktemp)"
cleanup() { rm -f "$OUT" "$STAGED_Z" "$TS_Z"; }
fail() {
  echo "[커밋 훅] '$1' 단계에서 실패해 커밋을 막았습니다. 아래 출력을 보고 고친 뒤 다시 커밋하세요(--no-verify 금지)." >&2
  cat "$OUT" >&2
  cleanup
  exit 2
}

# 스테이지 파일 목록은 NUL로 나눠 받는다(공백이 든 경로 대응)
git diff --cached --name-only -z --diff-filter=ACMR > "$STAGED_Z"
while IFS= read -r -d '' f; do
  case "$f" in
    *.ts | *.tsx) printf '%s\0' "$f" ;;
  esac
done < "$STAGED_Z" > "$TS_Z"

npx lint-staged > "$OUT" 2>&1 || fail "lint:staged"
npm run -s typecheck > "$OUT" 2>&1 || fail "typecheck"

if [ -s "$TS_Z" ]; then
  xargs -0 npx jest --bail --findRelatedTests --passWithNoTests < "$TS_Z" > "$OUT" 2>&1 || fail "test"
fi

if tr '\0' '\n' < "$STAGED_Z" | grep -q '^supabase/'; then
  npm run -s test:db > "$OUT" 2>&1 || fail "test:db"
fi

cleanup
exit 0
