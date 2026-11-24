// 명령 실행기(Node 내장만).
import { spawnSync } from 'node:child_process';

const SHELL_CMDS = new Set(['npm', 'npx']);
const SAFE = /^[A-Za-z0-9_\-.:\/\\=@,+]+$/;

/**
 * cmd.exe(shell: true)용 인자 인용. Node는 shell 모드에서 인자를 이어 붙이기만 하므로
 * 직접 인용해야 `&`, `|` 같은 인젝션을 막는다. cmd는 `\"`를 이스케이프로 보지 않아 따옴표가 든 인자는 인용을 깨고,
 * `%VAR%` 확장과 줄바꿈도 인용으로 막을 수 없으므로 그런 인자는 거부한다.
 * 큰따옴표 안에서 `& | < > ^ ( )`는 문자 그대로이고 `!`는 지연 확장이 꺼져 있어 안전하다.
 */
export function quoteWinArg(arg) {
  const s = String(arg);
  if (/["%\r\n\0]/.test(s)) throw new Error(`shell 인자로 안전하지 않은 문자: ${JSON.stringify(s.slice(0, 40))}`);
  if (s !== '' && SAFE.test(s)) return s;
  return '"' + s.replace(/(\\+)$/, '$1$1') + '"';
}

/**
 * spawnSync 래퍼. Windows에서 npm/npx(.cmd)만 shell: true로 돌린다.
 * gh는 실행 파일(gh.exe)이라 shell 없이 실행한다: 여러 줄 본문 같은 인자를 안전하게 넘기기 위해서다.
 */
export function run(cmd, args = [], opts = {}) {
  const useShell = process.platform === 'win32' && SHELL_CMDS.has(cmd);
  // shell 모드는 args 배열 없이 인용한 명령 문자열 하나로 호출한다(Node DEP0190 경고 회피).
  const o = {
    cwd: opts.cwd,
    input: opts.input,
    encoding: 'utf8',
    shell: useShell,
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  };
  const r = useShell ? spawnSync([cmd, ...args.map(quoteWinArg)].join(' '), o) : spawnSync(cmd, args, o);
  if (r.error) return { status: 1, stdout: r.stdout ?? '', stderr: String(r.stderr || r.error.message) };
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** gh를 실행해 JSON을 돌려준다. 실패·빈 출력·JSON 오류는 Error('gh 조회 실패: ...'). */
export function ghJson(args, runner = run) {
  const summary = args.slice(0, 4).join(' ');
  const fail = (why) => new Error(`gh 조회 실패: ${summary}: ${why}`);
  const r = runner('gh', args);
  if (r.status !== 0) throw fail((r.stderr || '').split(/\r?\n/)[0]);
  if (!r.stdout || !r.stdout.trim()) throw fail('출력 없음');
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw fail('JSON 오류');
  }
}
