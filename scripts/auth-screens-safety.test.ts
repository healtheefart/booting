import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 로그인·설정 화면을 다시 짜도 지켜야 할 것(M6-T4 보안 검토 ★). 화면 파일은 렌더러 없이 소스로 본다.
// 1. 로그아웃·계정 삭제는 destructive 확인 버튼을 거쳐서만 실행된다(SOC-R7, AUTH-R9).
//    계정 삭제의 [다시 시도]는 확인을 거친 삭제가 실패한 뒤(`failed`)에만 보이므로 허용한다.
// 2. 로그인 화면은 딥링크로 받은 `error` 값을 보여 주지 않고 있는지만 본다(고정 문구만, AUTH-R2).
// 3. 정리 함수(AUTH-R9), 만 14세 확인 초기값(AUTH-R11), 로그·안내·레이블에 원문·사진 주소를 넣지 않는 경계(M6-T4 보안 확인).

const ROOT = join(__dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/**
 * `run` 이름이 나오는 곳 가운데 정의(`const run =`), destructive 확인 버튼, 실패 뒤 [다시 시도] 블록 밖에 있는 것의 위치.
 * 호출(`run()`)뿐 아니라 함수를 그대로 넘기는 것(`onPress={run}`)도 잡는다.
 */
function unconfirmedCalls(source: string, run: string): number[] {
  const use = new RegExp(`\\b${run}\\b`, 'g');
  const bad: number[] = [];
  for (const m of source.matchAll(use)) {
    const at = m.index ?? 0;
    const lineStart = source.lastIndexOf('\n', at) + 1;
    const lineEnd = source.indexOf('\n', at);
    const line = source.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
    if (new RegExp(`^\\s*const ${run} = async \\(\\) => \\{$`).test(line)) continue;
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

/**
 * `error` 파라미터 이름이 쓰인 줄. 꺼내는 줄(`const { error } = useLocalSearchParams<{ error?: string }>()`)과
 * 따옴표 안 글자(`'error'`)는 뺀다. 금지 목록이 못 잡는 꼴(`error.toString()`, `error ?? ''`)도 여기서 드러난다.
 */
function errorUses(source: string): string[] {
  return source
    .split('\n')
    .filter((line) => !/const \{ error \} = useLocalSearchParams/.test(line))
    .map((line) => line.replace(/'[^']*'/g, "''"))
    .filter((line) => /\berror\b/.test(line));
}

/** import 줄을 뺀 곳에서 `name`이 나오는 횟수. 문구 키 같은 속성 이름(`s.logout`)은 세지 않는다. */
function usesOutsideImport(source: string, name: string): number {
  const body = source.replace(/^import[\s\S]*?from '[^']+';$/gm, '');
  return body.match(new RegExp(`(?<![.\\w])${name}\\b`, 'g'))?.length ?? 0;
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
    // 함수를 호출하지 않고 그대로 넘겨도 확인을 건너뛴다
    expect(unconfirmedCalls('<AppButton onPress={doLogout} />', 'doLogout')).toHaveLength(1);
    expect(unconfirmedCalls('  const doLogout = async () => {', 'doLogout')).toEqual([]);
    expect(usesOutsideImport("import { logout } from 'x';\nconst a = logout;\nlogout({});", 'logout')).toBe(2);

    const settings = read('app/(modals)/settings.tsx');
    const remove = read('app/(modals)/settings/delete-account.tsx');
    expect(unconfirmedCalls(settings, 'doLogout')).toEqual([]);
    expect(hasDestructiveCall(settings, 'doLogout')).toBe(true);
    expect(unconfirmedCalls(remove, 'doDelete')).toEqual([]);
    expect(hasDestructiveCall(remove, 'doDelete')).toBe(true);
    // 실제 삭제·로그아웃 함수는 확인 뒤 실행되는 함수 안에서만 부른다
    // (넘겨지는 곳도 세므로 다른 곳에서 쓰면 늘어난다)
    expect(usesOutsideImport(settings, 'logout')).toBe(1);
    expect(settings).toMatch(/await logout\(\{/);
    expect(usesOutsideImport(remove, 'deleteMyAccount')).toBe(1);
    expect(remove).toMatch(/await deleteMyAccount\(\{/);
  });

  test('보안: 로그인 화면은 error 파라미터 값을 보여 주지 않고 고정 문구만 보여 줌', () => {
    expect(errorValueLeaks('<AppText>{error}</AppText>')).not.toEqual([]);
    expect(errorValueLeaks('notice.show(error, "error")')).not.toEqual([]);
    expect(errorValueLeaks('label={`${error}`}')).not.toEqual([]);
    expect(errorValueLeaks('accessibilityLabel={error}')).not.toEqual([]);
    expect(errorValueLeaks('{failed || error ? <AppText>{s.failed}</AppText> : null}')).toEqual([]);
    expect(errorUses("if (result.status === 'error') x();\n{error.toString()}")).toEqual(['{error.toString()}']);

    const login = read('app/(auth)/login.tsx');
    expect(errorValueLeaks(login)).toEqual([]);
    // `error`는 있는지 확인하는 한 곳에만 쓴다
    expect(errorUses(login).map((l) => l.trim())).toEqual(['{failed || error ? (']);
    expect(login).toMatch(/failed \|\| error \?/);
    expect(login).toContain('{s.failed}');
  });

  test('보안: 로그인·설정 화면은 정리 함수·만 14세 확인 초기값·로그·레이블 경계를 지킴', () => {
    expect(clearQueueCalls('clearQueue: async () => {\n  await resetMergeJobs();\n},')).toEqual(['resetMergeJobs']);
    expect(labelValuesOutsideStrings('accessibilityLabel={uri} label={s.ok}')).toEqual(['uri']);
    expect(labelValuesOutsideStrings('label={busy ? s.saving : s.save}')).toEqual([]);

    // 1. 로그아웃·계정 삭제 뒤 정리(AUTH-R9): 합치기 작업·업로드 대기열·촬영 문맥·지난 입력값(REC-R19)을 모두 지운다
    for (const path of ['app/(modals)/settings.tsx', 'app/(modals)/settings/delete-account.tsx']) {
      expect(clearQueueCalls(read(path))).toEqual([
        'resetMergeJobs',
        'clearUploadQueue',
        'clearRecordContextCache',
        'clearLastValues',
      ]);
      expect(read(path)).toMatch(/clearQueryCache: \(\) => queryClient\.clear\(\)/);
      expect(read(path)).toMatch(/resetStores: \(\) => usePendingInviteStore\.setState\(\{ code: null \}\)/);
    }
    // 2. 만 14세 확인은 꺼진 채로 시작한다(AUTH-R11)
    expect(read('app/(auth)/onboarding.tsx')).toMatch(/const \[ageConfirmed, setAgeConfirmed\] = useState\(false\);/);
    // 3. 로그: console 없음, Sentry는 정리 함수를 거치는 captureException(e) 두 곳뿐
    const sources = SCREENS.map(read).join('\n');
    expect(sources.match(/\bconsole\./g)).toBeNull();
    expect(sources.match(/\bSentry\.\w+\([^)]*\)/g)).toEqual([
      'Sentry.captureException(e)',
      'Sentry.captureException(e)',
    ]);
    // 4. 콜백 화면은 받은 주소·오류 원문을 화면 안내로 내보내지 않는다(AUTH-R2)
    expect(read('app/auth/callback.tsx')).not.toMatch(/useNotice|\bshow\(|\.message\b|\{url\}/);
    // 5. 접근성 레이블과 글자 레이블은 문구 파일 값만 쓴다(사진 주소 uri를 넣지 않는다)
    for (const path of SCREENS) expect([path, labelValuesOutsideStrings(read(path))]).toEqual([path, []]);
  });
});

const SCREENS = [
  'app/(auth)/login.tsx',
  'app/(auth)/onboarding.tsx',
  'app/auth/callback.tsx',
  'app/(modals)/settings.tsx',
  'app/(modals)/settings/profile.tsx',
  'app/(modals)/settings/delete-account.tsx',
  'components/policy-links.tsx',
];

/** `clearQueue: async () => { … }` 블록 안에서 await로 부르는 함수 이름(순서대로). */
function clearQueueCalls(source: string): string[] {
  const start = source.indexOf('clearQueue: async () => {');
  if (start === -1) return [];
  // 블록은 처음 나오는 `},`에서 끝난다(안쪽에 다른 블록이 없다)
  const end = source.indexOf('},', start);
  const block = source.slice(start, end === -1 ? undefined : end);
  return [...block.matchAll(/await (\w+)\(/g)].map((m) => m[1] ?? '');
}

/** `label={…}`·`accessibilityLabel={…}` 값 가운데 문구 객체(s·o·i·authStrings·blockStrings) 값이 아닌 것. */
function labelValuesOutsideStrings(source: string): string[] {
  const fromStrings = /^(s|o|i|authStrings|blockStrings)\.[\w.]+(\(\w+\))?$/;
  const choice = /^\w+ \? (s|o)\.\w+ : (s|o)\.\w+$/;
  return [...source.matchAll(/\b(?:accessibilityLabel|label)=\{([^}]*)\}/g)]
    .map((m) => (m[1] ?? '').trim())
    .filter((v) => !fromStrings.test(v) && !choice.test(v));
}
