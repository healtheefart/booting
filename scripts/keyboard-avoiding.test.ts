import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// #250: 입력 화면의 `KeyboardAvoidingView`가 Android에서 `behavior`를 `undefined`로 두어 여백이 생기지 않았다.
// Android 15+(targetSdk 35+)는 화면 끝까지 그리기가 강제라 `adjustResize`로 창이 줄지 않으므로, 키보드를 피하려면
// 두 플랫폼 모두 `behavior="padding"`이어야 한다(에뮬레이터 API 36에서 스택 화면·모달 화면·RN Modal 모두 확인).
// 화면 파일은 렌더러 없이 소스로 본다.

const ROOT = join(__dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

function sourceFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(join(ROOT, path)).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [relative(ROOT, join(ROOT, path))] : [];
  });
}

const FILES = ['app', 'src', 'components'].flatMap(sourceFiles);
const users = FILES.filter((path) => /<KeyboardAvoidingView\b/.test(read(path)));

/** 파일 안 모든 `<KeyboardAvoidingView ...>` 여는 태그의 `behavior` 값 */
function behaviors(source: string): string[] {
  return [...source.matchAll(/<KeyboardAvoidingView\b([^>]*)>/g)].map(
    ([, props]) => /behavior=(\{[^}]*\}|"[^"]*")/.exec(props ?? '')?.[1] ?? '(없음)',
  );
}

describe('키보드가 입력란을 가리지 않음(#250)', () => {
  test('검사 자체가 Android에서 꺼진 behavior를 잡음', () => {
    expect(
      behaviors(
        "<KeyboardAvoidingView style={s} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>\n<KeyboardAvoidingView\n  style={s}\n  behavior=\"padding\"\n>\n<KeyboardAvoidingView style={s}>",
      ),
    ).toEqual(["{Platform.OS === 'ios' ? 'padding' : undefined}", '"padding"', '(없음)']);
  });

  test('채팅·댓글·챌린지 만들기 등 입력 화면이 모두 검사 대상에 들어 있음', () => {
    for (const path of [
      'app/group/[id]/index.tsx',
      'src/features/social/CommentSheet.tsx',
      'app/(modals)/challenge-new/[groupId].tsx',
      'app/(modals)/challenge-edit/[id].tsx',
      'app/(modals)/group-new.tsx',
      'app/(modals)/settings/profile.tsx',
      'app/(auth)/onboarding.tsx',
      'src/features/care/CareSendForm.tsx',
      'src/features/records/memo-editor.tsx',
      'src/features/records/record-form.tsx',
    ]) {
      expect(users).toContain(join(path));
    }
  });

  test.each(users)('%s: 두 플랫폼 모두 behavior="padding"', (path) => {
    const found = behaviors(read(path));
    expect(found.length).toBeGreaterThan(0);
    for (const behavior of found) expect(behavior).toBe('"padding"');
  });
});
