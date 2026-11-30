import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

// 입력창 글씨 상한 강제(SOC-R8, core-beliefs 14). 큰 글씨 모드와 OS 글꼴 배율을 곱해도 2.0배를 넘지 않게
// 모든 react-native TextInput에 maxFontSizeMultiplier를 적게 한다(AppText는 components/ui.tsx가 이미 적용).
// eslint.config.js는 다른 작업(#163)이 고치는 중이라 같은 검사를 이 테스트로 둔다(npm run verify의 jest가 돌린다).

const ROOT = join(__dirname, '..');
const DIRS = ['app', 'src', 'components'];

/** react-native에서 TextInput을 불러온 이름(별칭 포함)과 네임스페이스 이름 */
function textInputNames(sf: ts.SourceFile): { names: Set<string>; namespaces: Set<string> } {
  const names = new Set<string>();
  const namespaces = new Set<string>();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue;
    if (st.moduleSpecifier.text !== 'react-native') continue;
    const b = st.importClause?.namedBindings;
    if (b && ts.isNamespaceImport(b)) namespaces.add(b.name.text);
    if (b && ts.isNamedImports(b)) {
      for (const el of b.elements) {
        if ((el.propertyName ?? el.name).text === 'TextInput') names.add(el.name.text);
      }
    }
  }
  return { names, namespaces };
}

/** maxFontSizeMultiplier 속성이 없는 TextInput의 줄 번호(1부터) */
function textInputsWithoutCap(source: string, fileName = 'x.tsx'): number[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const { names, namespaces } = textInputNames(sf);
  const out: number[] = [];
  const isTextInput = (tag: ts.JsxTagNameExpression): boolean =>
    (ts.isIdentifier(tag) && names.has(tag.text)) ||
    (ts.isPropertyAccessExpression(tag) &&
      tag.name.text === 'TextInput' &&
      ts.isIdentifier(tag.expression) &&
      namespaces.has(tag.expression.text));
  const visit = (node: ts.Node) => {
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && isTextInput(node.tagName)) {
      const has = node.attributes.properties.some(
        (p) => ts.isJsxAttribute(p) && ts.isIdentifier(p.name) && p.name.text === 'maxFontSizeMultiplier',
      );
      if (!has) out.push(sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...sourceFiles(p));
    else if (/\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name)) out.push(p);
  }
  return out;
}

describe('SOC-R8: 입력창 글씨 상한', () => {
  it('SOC-R8: 앱의 모든 TextInput에 maxFontSizeMultiplier가 있음', () => {
    const missing: string[] = [];
    for (const d of DIRS) {
      for (const f of sourceFiles(join(ROOT, d))) {
        for (const line of textInputsWithoutCap(readFileSync(f, 'utf8'), f)) {
          missing.push(`${relative(ROOT, f).replace(/\\/g, '/')}:${line}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('SOC-R8: 상한이 빠진 TextInput은 별칭·네임스페이스로 불러도 잡음', () => {
    const src = [
      "import * as RN from 'react-native';",
      "import { TextInput, TextInput as Field } from 'react-native';",
      'export const A = () => <TextInput value="a" />;',
      'export const B = () => <Field value="b"></Field>;',
      'export const C = () => <RN.TextInput value="c" />;',
      'export const D = () => <TextInput maxFontSizeMultiplier={1.5} value="d" />;',
    ].join('\n');
    expect(textInputsWithoutCap(src)).toEqual([3, 4, 5]);
  });

  it('SOC-R8: react-native가 아닌 TextInput은 보지 않음', () => {
    const src = ["import { TextInput } from './mine';", 'export const A = () => <TextInput />;'].join('\n');
    expect(textInputsWithoutCap(src)).toEqual([]);
  });
});
