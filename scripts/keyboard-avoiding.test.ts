import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// #250: Android 15+(targetSdk 35+)는 화면 끝까지 그리기가 강제라 키보드가 떠도 창이 줄지 않는다. RN의
// `KeyboardAvoidingView`는 Android에서 전역 레이아웃 때 한 번 읽은 키보드 위치로 여백을 정해서, 키보드가 다
// 올라오기 전 값(여백 0)에 머문다. 그래서 채팅·댓글 입력줄과 입력란이 키보드 밑에 숨었다(`behavior="padding"`도
// 효과 없음, M6-T13). 키보드 인셋을 직접 받는 `react-native-keyboard-controller`만 쓰도록 소스로 지킨다.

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

/** `react-native`에서 `KeyboardAvoidingView`를 가져오는지 */
const importsRnKav = (source: string) =>
  /import\s*\{[^}]*\bKeyboardAvoidingView\b[^}]*\}\s*from\s*'react-native'/.test(source);
/** 키보드 인셋을 직접 받는 라이브러리에서 가져오는지 */
const importsControllerKav = (source: string) =>
  /import\s*\{[^}]*\bKeyboardAvoidingView\b[^}]*\}\s*from\s*'react-native-keyboard-controller'/.test(source);

describe('키보드가 입력란을 가리지 않음(#250)', () => {
  test('검사 자체가 RN KeyboardAvoidingView와 Android에서 꺼진 behavior를 잡음', () => {
    expect(importsRnKav("import { KeyboardAvoidingView, Platform } from 'react-native';")).toBe(true);
    expect(importsRnKav("import {\n  KeyboardAvoidingView,\n  Modal,\n} from 'react-native';")).toBe(true);
    expect(importsControllerKav("import { KeyboardAvoidingView } from 'react-native-keyboard-controller';")).toBe(true);
    expect(
      /Platform\.OS === 'ios' \? 'padding' : undefined/.test(
        "behavior={Platform.OS === 'ios' ? 'padding' : undefined}",
      ),
    ).toBe(true);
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

  test.each(users)('%s: 키보드 인셋을 직접 받는 KeyboardAvoidingView를 쓰고 Android에서도 켬', (path) => {
    const source = read(path);
    expect(importsRnKav(source)).toBe(false);
    expect(importsControllerKav(source)).toBe(true);
    // Android에서 behavior를 끄면 여백이 생기지 않는다
    expect(source).not.toMatch(/'padding'\s*:\s*undefined/);
    expect(source).not.toMatch(/behavior=\{undefined\}/);
  });

  test('앱 루트가 KeyboardProvider로 감싸져 키보드 인셋을 받음', () => {
    const layout = read('app/_layout.tsx');
    expect(layout).toMatch(/import\s*\{[^}]*\bKeyboardProvider\b[^}]*\}\s*from\s*'react-native-keyboard-controller'/);
    expect(layout).toMatch(/<KeyboardProvider\b/);
  });
});
