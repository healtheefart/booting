// Claude PreToolUse 훅: `gh pr create` 직전에 보안·게이트·이슈 번호를 확인한다.
// 막으면 stderr에 단계와 사유를 쓰고 종료 2. settings.json의 PreToolUse(Bash|PowerShell)에 등록한다.
import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { missingIssueRefs } from '../../scripts/harness/issue-check.mjs';

const HOOK_DIR = dirname(fileURLToPath(import.meta.url));
const TIMEOUT_MS = 120_000;
const SCRIPTS = resolve(HOOK_DIR, '../../scripts/harness');

/** `gh pr create`/`gh pr new` 감지(heredoc·here-string 본문 제외)와 --body-file 값. */
export function prCreateCommand(command) {
  const cmd = String(command ?? '')
    .replace(/<<-?[ \t]*(["']?)([A-Za-z_][\w-]*)\1[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\r?\n|$)/g, '<<HEREDOC')
    .replace(/@(["'])\r?\n[\s\S]*?\r?\n\1@/g, '@HERESTRING@')
    .replace(/[\\\x60]\r?\n/g, ' '); // 줄 이음(\, PowerShell 백틱)은 공백으로
  // gh는 명령 위치(줄 처음, ; & | ( 뒤)에서만 인식한다. 따옴표 안 텍스트는 명령이 아니다.
  const pre = String.raw`(?:^|[;&|(\n])[ \t]*`;
  const arg = String.raw`(?:"[^"]*"|'[^']*'|\S+)`;
  const opts = String.raw`(?:\s+(?:-R\s+${arg}|--repo\s+${arg}|--repo=\S+))*`;
  const re = new RegExp(pre + 'gh' + opts + String.raw`\s+pr\s+(?:create|new)(?=$|[\s"';&|)\x60])`, 'g');
  const matches = [...cmd.matchAll(re)];
  if (!matches.length) return { isCreate: false, bodyFile: null };
  let bodyFile = null;
  for (const m of matches) {
    const rest = cmd.slice(m.index + m[0].length);
    const tokens = [];
    let cur = '';
    let q = null;
    let has = false;
    for (let i = 0; i < rest.length; i++) {
      const c = rest[i];
      if (q) {
        if (c === q) q = null;
        else cur += c;
        continue;
      }
      if (c === '"' || c === "'") {
        q = c;
        has = true;
        continue;
      }
      if (/[;&|)\n]/.test(c)) break;
      if (/\s/.test(c)) {
        if (cur || has) tokens.push(cur);
        cur = '';
        has = false;
        continue;
      }
      cur += c;
    }
    if (cur || has) tokens.push(cur);
    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      if (tok === '--body-file' || tok === '-F') {
        if (t + 1 < tokens.length) bodyFile = tokens[t + 1];
        t++;
      } else if (tok.startsWith('--body-file=')) bodyFile = tok.slice('--body-file='.length);
      else if (/^-F.+/.test(tok)) bodyFile = tok.slice(2);
    }
  }
  return { isCreate: true, bodyFile };
}

function block(stage, reason, details = []) {
  process.stderr.write([`[PR 생성 훅] '${stage}' 단계에서 막았습니다: ${reason}`, ...details].join('\n') + '\n');
  return 2;
}

const outLines = (r) =>
  `${r.stdout ?? ''}\n${r.stderr ?? ''}`
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter(Boolean);

function runScript(name, args) {
  return spawnSync(process.execPath, [resolve(SCRIPTS, name), ...args], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: TIMEOUT_MS,
  });
}

export function main(input) {
  let data = {};
  try {
    data = JSON.parse(input);
  } catch {
    return 0;
  }
  const { isCreate, bodyFile } = prCreateCommand(data.tool_input?.command);
  if (!isCreate) return 0;

  const root = process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();
  const br = spawnSync('git', ['-C', root, 'branch', '--show-current'], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30_000,
  });
  if (br.error || br.status !== 0) return block('branch', '현재 브랜치를 알 수 없습니다', outLines(br));
  const branch = br.stdout.trim();
  if (!/^(?:m\d+|fix)\//.test(branch)) return 0;

  if (!bodyFile) {
    return block('body-file', '`--body-file`로 본문을 넘기세요', [
      `브랜치 ${branch}의 PR은 본문 파일이 있어야 확인할 수 있습니다.`,
    ]);
  }
  const bodyPath = isAbsolute(bodyFile) ? bodyFile : resolve(data.cwd || root, bodyFile);
  let body;
  try {
    body = readFileSync(bodyPath, 'utf8');
  } catch (e) {
    return block('body-file', `본문 파일을 읽을 수 없습니다: ${bodyFile}`, [String(e.message)]);
  }

  const sec = runScript('security-gate.mjs', ['--root', root, '--final']);
  if (sec.status !== 0) return block('security-gate', '보안 게이트 실패', outLines(sec));
  const gate = runScript('gate-check.mjs', ['--root', root, '--final']);
  if (gate.status !== 0) return block('gate-check', '게이트 확인 실패', outLines(gate));
  const missing = missingIssueRefs(body);
  if (missing.length)
    return block(
      'issue-check',
      '이슈 번호(#N)가 없는 항목이 있습니다',
      missing.map((l) => `- ${l}`),
    );

  const risk = runScript('risk-scan.mjs', ['--base', 'origin/main', '--root', root]);
  if (risk.status === 3) {
    process.stderr.write(
      ['[PR 생성 훅] 위험 변경 탐지 — 조정자가 needs-human 라벨을 붙입니다', ...outLines(risk)].join('\n') + '\n',
    );
  } else if (risk.status !== 0) {
    process.stderr.write(['[PR 생성 훅] 위험 변경 조회 실패(막지 않음)', ...outLines(risk)].join('\n') + '\n');
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let s = '';
  process.stdin.setEncoding('utf8');
  process.stdin
    .on('data', (d) => (s += d))
    .on('end', () => {
      process.exitCode = main(s);
    });
}
