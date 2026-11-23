/**
 * @jest-environment node
 */
// ARCHITECTURE.md 의존 방향 규칙이 ESLint로 강제되는지 확인한다.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const featA = join(root, 'src/features/zz-lint-a');
const featB = join(root, 'src/features/zz-lint-b');
const featC = join(root, 'src/features/zz-lint-c');
const libDir = join(root, 'src/lib/zz-lint');

beforeAll(() => {
  for (const d of [featA, featB, featC, libDir]) mkdirSync(d, { recursive: true });
  writeFileSync(join(featA, 'index.ts'), 'export const a = 1;\n');
  writeFileSync(join(featA, 'inner.ts'), 'export const inner = 1;\n');
  writeFileSync(join(featC, 'index.tsx'), 'export const c = 1;\n');
  writeFileSync(join(featC, 'inner.tsx'), 'export const innerC = 1;\n');
  writeFileSync(join(libDir, 'util.ts'), 'export const util = 1;\n');
});

afterAll(() => {
  for (const d of [featA, featB, featC, libDir]) rmSync(d, { recursive: true, force: true });
});

async function messages(filePath: string, code: string): Promise<string[]> {
  const r = spawnSync(
    process.execPath,
    [
      join(root, 'node_modules/eslint/bin/eslint.js'),
      '--format',
      'json',
      '--stdin',
      '--stdin-filename',
      join(root, filePath),
    ],
    {
      cwd: root,
      input: code,
      encoding: 'utf8',
    },
  );
  const parsed = JSON.parse(r.stdout || '[]') as { messages: { ruleId: string | null; message: string }[] }[];
  return (parsed[0]?.messages ?? []).map((m) => `${m.ruleId}: ${m.message}`);
}

it('src/lib는 features를 import할 수 없다', async () => {
  const msgs = await messages(
    'src/lib/zz-lint/x.ts',
    "import { a } from '@/src/features/zz-lint-a';\nexport const x = a;\n",
  );
  expect(msgs.join('\n')).toMatch(/src\/lib는 features/);
});

it('다른 기능의 내부 파일은 import할 수 없다(별칭)', async () => {
  const msgs = await messages(
    'src/features/zz-lint-b/x.ts',
    "import { inner } from '@/src/features/zz-lint-a/inner';\nexport const x = inner;\n",
  );
  expect(msgs.join('\n')).toMatch(/index\.ts/);
});

it('다른 기능의 내부 파일은 import할 수 없다(상대 경로)', async () => {
  const msgs = await messages(
    'src/features/zz-lint-b/x.ts',
    "import { inner } from '../zz-lint-a/inner';\nexport const x = inner;\n",
  );
  expect(msgs.join('\n')).toMatch(/index\.ts/);
});

it('다른 기능의 index.ts는 import할 수 있다', async () => {
  const msgs = await messages(
    'src/features/zz-lint-b/x.ts',
    "import { a } from '@/src/features/zz-lint-a';\nexport const x = a;\n",
  );
  expect(msgs.filter((m) => m.startsWith('import/no-restricted-paths'))).toEqual([]);
});

it('다른 기능의 index.tsx도 공개 진입점으로 import할 수 있다', async () => {
  const msgs = await messages(
    'src/features/zz-lint-b/x.ts',
    "import { c } from '@/src/features/zz-lint-c';\nexport const x = c;\n",
  );
  expect(msgs.filter((m) => m.startsWith('import/no-restricted-paths'))).toEqual([]);
});

it('index.tsx를 쓰는 기능도 내부 파일은 import할 수 없다', async () => {
  const msgs = await messages(
    'src/features/zz-lint-b/x.ts',
    "import { innerC } from '@/src/features/zz-lint-c/inner';\nexport const x = innerC;\n",
  );
  expect(msgs.join('\n')).toMatch(/index\.ts/);
});

it('features와 lib는 app을 import할 수 없다', async () => {
  const msgs = await messages('src/lib/zz-lint/y.ts', "import x from '@/app/_layout';\nexport const y = x;\n");
  expect(msgs.join('\n')).toMatch(/app\//);
});

it('any를 쓰면 에러', async () => {
  const msgs = await messages('src/lib/zz-lint/z.ts', 'export const z: any = 1;\n');
  expect(msgs.join('\n')).toMatch(/no-explicit-any/);
});

it('빈 catch는 에러', async () => {
  const msgs = await messages(
    'src/lib/zz-lint/w.ts',
    'export function w() {\n  try {\n    return 1;\n  } catch {}\n}\n',
  );
  expect(msgs.join('\n')).toMatch(/no-empty/);
});
