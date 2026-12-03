import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 내 기록·하루 영상·댓글 화면을 다시 짜도 지켜야 할 것(M6-T8 보안 검토 ★). 화면 파일은 렌더러 없이 소스로 본다.
// 기록 삭제(REC-R12)와 댓글 삭제(SOC-R2)는 [취소]와 destructive 버튼이 있는 확인 Alert의
// destructive 버튼 onPress 안에서만 서버 함수를 부른다. 안내용 팝업을 화면 안 안내로 바꾸는 리디자인이
// 확인 팝업까지 없애거나, 삭제를 버튼에 바로 붙이면 이 검사가 실패한다.

const ROOT = join(__dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/** `const <name> = <hook>(` 꼴로 삭제 뮤테이션을 받은 변수 이름들. */
function hookBindings(source: string, hook: string): string[] {
  return [...source.matchAll(new RegExp(`const (\\w+) = ${hook}\\(`, 'g'))].map((m) => m[1] ?? '');
}

/**
 * `name`(삭제 뮤테이션 변수)이 쓰인 곳 가운데, 확인을 거치지 않는 것의 줄 내용.
 * 허용하는 것: 받는 줄(`const name = hook(`), 상태 읽기(`name.isPending`), 그리고
 * `Alert.alert(` 안 `style: 'cancel'` 버튼 뒤 `style: 'destructive', onPress: () => {` 본문에 바로 있는
 * `name.mutate(`·`name.mutateAsync(` 호출. 함수를 그대로 넘기기(`onPress={name.mutate}`)나 다른 이름으로 옮기기도 잡는다.
 */
function unconfirmedDeletes(source: string, name: string): string[] {
  const bad: string[] = [];
  for (const m of source.matchAll(new RegExp(`(?<![.\\w])${name}\\b`, 'g'))) {
    const at = m.index ?? 0;
    const rest = source.slice(at);
    const lineStart = source.lastIndexOf('\n', at) + 1;
    const lineEnd = source.indexOf('\n', at);
    const line = source.slice(lineStart, lineEnd === -1 ? undefined : lineEnd).trim();
    if (new RegExp(`^const ${name} = use\\w+\\(`).test(line)) continue;
    if (new RegExp(`^${name}\\.isPending\\b`).test(rest)) continue;
    if (new RegExp(`^${name}\\.mutate(Async)?\\(`).test(rest)) {
      const alertAt = source.lastIndexOf('Alert.alert(', at);
      const before = alertAt === -1 ? '' : source.slice(alertAt, at);
      // 버튼 배열이 닫히지 않은(`]` 없음) 같은 Alert 안, destructive onPress 본문의 중괄호 안쪽 첫 단계에 있어야 한다
      const confirmed =
        /^Alert\.alert\([^\]]*style:\s*'cancel'[^\]]*style:\s*'destructive',\s*onPress:\s*\(\)\s*=>\s*\{[^{}]*$/.test(
          before,
        );
      if (confirmed) continue;
    }
    bad.push(line);
  }
  return bad;
}

/** 삭제 서버 함수를 확인 뒤에 부르는 곳의 수. */
const confirmedCalls = (source: string, name: string) =>
  source.match(new RegExp(`(?<![.\\w])${name}\\.mutate(Async)?\\(`, 'g'))?.length ?? 0;

const TARGETS = [
  { path: 'app/(tabs)/my-records.tsx', hook: 'useDeleteRecord', name: 'removeRecord' },
  { path: 'app/challenge/[id]/reel/[userId]/[day].tsx', hook: 'useDeleteRecord', name: 'remove' },
  { path: 'src/features/social/CommentSheet.tsx', hook: 'useDeleteComment', name: 'del' },
] as const;

describe('기록·댓글 삭제 안전 검사', () => {
  test('보안: 기록·댓글 삭제는 destructive 확인을 거쳐서만 서버 함수를 부름', () => {
    // 검사 자체가 확인을 건너뛰는 호출을 잡는지 먼저 본다
    const confirmed = [
      'const del = useDeleteComment(t);',
      'const go = () => Alert.alert(s.t, s.b, [',
      "  { text: s.no, style: 'cancel' },",
      "  { text: s.yes, style: 'destructive', onPress: () => {",
      '    setError(null);',
      '    del.mutate(id);',
      '  } },',
      ']);',
      'const busy = del.isPending;',
    ].join('\n');
    expect(unconfirmedDeletes(confirmed, 'del')).toEqual([]);
    expect(confirmedCalls(confirmed, 'del')).toBe(1);
    // 버튼에 바로 붙인 삭제
    expect(unconfirmedDeletes('<AppButton onPress={() => del.mutate(id)} />', 'del')).toEqual([
      '<AppButton onPress={() => del.mutate(id)} />',
    ]);
    // 함수를 그대로 넘기기, 다른 이름으로 옮기기
    expect(unconfirmedDeletes('<AppButton onPress={del.mutate} />', 'del')).toHaveLength(1);
    expect(unconfirmedDeletes('const x = del;', 'del')).toHaveLength(1);
    // 취소 버튼이 없는 Alert(안내용 팝업)이나 destructive가 아닌 버튼
    expect(
      unconfirmedDeletes(
        "Alert.alert(s.t, s.b, [{ text: s.yes, style: 'destructive', onPress: () => {\ndel.mutate(id);",
        'del',
      ),
    ).toHaveLength(1);
    expect(
      unconfirmedDeletes(
        "Alert.alert(s.t, s.b, [{ text: s.no, style: 'cancel' }, { text: s.yes, onPress: () => {\ndel.mutate(id);",
        'del',
      ),
    ).toHaveLength(1);
    // 확인 Alert가 닫힌 뒤(버튼 배열 `]` 뒤)에 부르기, destructive onPress 안의 다른 콜백 안에서 부르기
    expect(unconfirmedDeletes(`${confirmed}\nconst later = () => del.mutate(id);`, 'del')).toHaveLength(1);
    expect(
      unconfirmedDeletes(
        "Alert.alert(s.t, s.b, [{ text: s.no, style: 'cancel' }, { text: s.yes, style: 'destructive', onPress: () => {\nsetTimeout(() => {\ndel.mutate(id);",
        'del',
      ),
    ).toHaveLength(1);
    // 이름 일부가 같은 다른 변수는 세지 않는다
    expect(unconfirmedDeletes('const delay = 1; x.del.mutate(id);', 'del')).toEqual([]);

    for (const { path, hook, name } of TARGETS) {
      const source = read(path);
      // 삭제 뮤테이션은 파일에 하나뿐이고 정해진 이름으로 받는다(다른 이름으로 몰래 부르지 않게)
      expect([path, hookBindings(source, hook)]).toEqual([path, [name]]);
      expect([path, unconfirmedDeletes(source, name)]).toEqual([path, []]);
      expect([path, confirmedCalls(source, name)]).toEqual([path, 1]);
    }
  });

  test('보안: 기록 삭제 실패 안내는 화면 안 안내로 고정 문장만 보여 줌', () => {
    const source = read('app/(tabs)/my-records.tsx');
    // 실패하면 recordStrings.manage.failed 문장만 넘기고 오류 원문은 넘기지 않는다
    expect(source).toMatch(/removeRecord\.mutateAsync\(target\)\.catch\(\(\) => notify\.show\(m\.failed, 'error'\)\)/);
    expect(source.match(/\bshow\(([^)]*)\)/g)).toEqual(["show(m.failed, 'error')"]);
    // 안내용 팝업은 없고, 남은 Alert는 고르기가 있는 삭제 확인 하나다
    expect(source.match(/Alert\.alert\(/g)).toHaveLength(1);
    expect(source).toMatch(/Alert\.alert\(m\.confirmTitle, m\.confirmBody, \[/);
  });
});
