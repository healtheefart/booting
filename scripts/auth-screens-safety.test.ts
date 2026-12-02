import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 로그인·설정 화면을 다시 짜도 지켜야 할 것(M6-T4 보안 검토 ★). 화면 파일은 렌더러 없이 소스로 본다.
// 1. 로그아웃·계정 삭제는 destructive 확인 버튼을 거쳐서만 실행된다(SOC-R7, AUTH-R9).
//    계정 삭제의 [다시 시도]는 확인을 거친 삭제가 실패한 뒤(`failed`)에만 보이므로 허용한다.
// 2. 로그인 화면은 딥링크로 받은 `error` 값을 보여 주지 않고 있는지만 본다(고정 문구만, AUTH-R2).

const ROOT = join(__dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/** `run(` 호출 가운데 destructive 확인 버튼이나 실패 뒤 [다시 시도] 블록 밖에 있는 것의 위치. */
function unconfirmedCalls(source: string, run: string): number[] {
  const call = new RegExp(`\\b${run}\\(`, 'g');
  const bad: number[] = [];
  for (const m of source.matchAll(call)) {
    const at = m.index ?? 0;
    const lineStart = source.lastIndexOf('\n', at) + 1;
    const lineEnd = source.indexOf('\n', at);
    const line = source.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
    if (/style:\s*'destructive'/.test(line) && /onPress/.test(line)) continue;
    const retryOpen = source.lastIndexOf('{failed ? (', at);
    if (retryOpen !== -1 && !source.slice(retryOpen, at).includes(') : null}')) continue;
    bad.push(at);
  }
  return bad;
}

/** destructive 확인 버튼에서 `run`을 부르는 곳이 하나 이상 있는가. */
function hasDestructiveCall(source: string, run: string): boolean {
  return new RegExp(`style:\\s*'destructive',\\s*onPress:\\s*\\(\\)\\s*=>\\s*void\\s+${run}\\(\\)`).test(source);
}

/** 로그인 화면에서 `error` 파라미터 값을 화면·안내·레이블로 내보내는 곳. 있는지 확인(`error ?`, `|| error`)만 허용한다. */
function errorValueLeaks(source: string): string[] {
  const patterns = [
    // `const { error } = useLocalSearchParams()` 구조 분해는 값을 꺼내기만 하므로 뺀다
    /\{\s*error\s*\}(?!\s*=)/g,
    /\$\{\s*error\b/g,
    /\bshow\([^)]*\berror\b/g,
    /String\(\s*error\s*\)/g,
    /[A-Za-z]+=\{\s*error\s*\}/g,
    /\+\s*error\b/g,
  ];
  return patterns.flatMap((p) => source.match(p) ?? []);
}

describe('로그인·설정 화면 안전 검사', () => {
  test('보안: 로그아웃·계정 삭제는 destructive 확인을 거쳐서만 실행됨', () => {
    // 검사 자체가 확인을 건너뛰는 호출을 잡는지 먼저 본다
    expect(unconfirmedCalls('<AppButton onPress={() => void doLogout()} />', 'doLogout')).toHaveLength(1);
    expect(
      unconfirmedCalls("{ text: s.ok, style: 'destructive', onPress: () => void doLogout() },", 'doLogout'),
    ).toEqual([]);
    expect(
      unconfirmedCalls('{failed ? (\n<AppButton onPress={() => void doDelete()} />\n) : null}', 'doDelete'),
    ).toEqual([]);
    expect(
      unconfirmedCalls('{failed ? (\n<A />\n) : null}\n<AppButton onPress={() => void doDelete()} />', 'doDelete'),
    ).toHaveLength(1);

    const settings = read('app/(modals)/settings.tsx');
    const remove = read('app/(modals)/settings/delete-account.tsx');
    expect(unconfirmedCalls(settings, 'doLogout')).toEqual([]);
    expect(hasDestructiveCall(settings, 'doLogout')).toBe(true);
    expect(unconfirmedCalls(remove, 'doDelete')).toEqual([]);
    expect(hasDestructiveCall(remove, 'doDelete')).toBe(true);
    // 실제 삭제·로그아웃 함수는 확인 뒤 실행되는 함수 안에서만 부른다
    expect(settings.match(/\blogout\(/g)).toHaveLength(1);
    expect(remove.match(/\bdeleteMyAccount\(/g)).toHaveLength(1);
  });

  test('보안: 로그인 화면은 error 파라미터 값을 보여 주지 않고 고정 문구만 보여 줌', () => {
    expect(errorValueLeaks('<AppText>{error}</AppText>')).not.toEqual([]);
    expect(errorValueLeaks('notice.show(error, "error")')).not.toEqual([]);
    expect(errorValueLeaks('label={`${error}`}')).not.toEqual([]);
    expect(errorValueLeaks('accessibilityLabel={error}')).not.toEqual([]);
    expect(errorValueLeaks('{failed || error ? <AppText>{s.failed}</AppText> : null}')).toEqual([]);

    const login = read('app/(auth)/login.tsx');
    expect(errorValueLeaks(login)).toEqual([]);
    expect(login).toMatch(/failed \|\| error \?/);
    expect(login).toContain('{s.failed}');
  });
});
