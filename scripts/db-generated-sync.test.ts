/**
 * @jest-environment node
 */
// 생성 파일(docs/generated/db-schema.md, src/lib/database.types.ts)이 supabase/migrations보다 낡지 않았는지 본다(#70).
// 마이그레이션을 추가하고 다시 만들지 않으면 실패한다. 고치는 방법은 docs/generated/README.md.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

const migrations = fs
  .readdirSync(path.join(ROOT, 'supabase', 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort();

/** db-schema.md에서 마이그레이션 목록, 테이블·view 이름, 트리거가 아닌 함수 이름을 읽는다. */
function parseSchemaDoc(md: string): { migrations: string[]; relations: string[]; functions: string[] } {
  return {
    migrations: [...md.matchAll(/^- `(\d+_\w+\.sql)`$/gm)].map((m) => m[1]!),
    relations: [...md.matchAll(/^### `(\w+)`$/gm)].map((m) => m[1]!).sort(),
    functions: [
      ...new Set(
        [...md.matchAll(/^\| `(\w+)\(.*?\)` \| `([^`]*)` \|/gm)].filter((m) => m[2] !== 'trigger').map((m) => m[1]!),
      ),
    ].sort(),
  };
}

/** database.types.ts의 public 스키마에서 한 절(Tables·Views·Functions)의 키 이름을 파일에 적힌 순서대로 읽는다. */
function typesSection(ts: string, name: string): string[] {
  const pub = ts.slice(ts.indexOf('\n  public: {'));
  const start = pub.indexOf(`\n    ${name}: {`);
  if (start < 0) return [];
  const end = pub.indexOf('\n    }', start + 1);
  const body = pub.slice(start, end);
  if (/: \{\n\s+\[_ in never\]: never/.test(body)) return [];
  return [...new Set([...body.matchAll(/^ {6}(\w+):/gm)].map((m) => m[1]!))];
}

/** database.types.ts의 public 스키마에서 Tables·Views·Functions 키 이름을 읽는다. */
function parseTypes(ts: string): { relations: string[]; functions: string[] } {
  const section = (name: string): string[] => typesSection(ts, name);
  return {
    relations: [...section('Tables'), ...section('Views')].sort(),
    functions: section('Functions').sort(),
  };
}

describe('생성 DB 파일이 마이그레이션과 맞다', () => {
  const doc = parseSchemaDoc(read('docs/generated/db-schema.md'));

  it('db-schema.md가 모든 마이그레이션을 반영했다(npm run gen:db-schema)', () => {
    expect(doc.migrations).toEqual(migrations);
  });

  it('database.types.ts가 있고 db-schema.md와 테이블·view가 같다(supabase gen types)', () => {
    expect(fs.existsSync(path.join(ROOT, 'src', 'lib', 'database.types.ts'))).toBe(true);
    expect(parseTypes(read('src/lib/database.types.ts')).relations).toEqual(doc.relations);
  });

  it('database.types.ts와 db-schema.md의 함수(트리거 제외)가 같다', () => {
    expect(parseTypes(read('src/lib/database.types.ts')).functions).toEqual(doc.functions);
  });

  // supabase gen types는 키를 이름순으로 쓴다. 순서가 어긋나면 손으로 고친 것이다(#94).
  it.each(['Tables', 'Views', 'Functions'])('database.types.ts의 %s 키가 생성기 순서(이름순)다', (name) => {
    const keys = typesSection(read('src/lib/database.types.ts'), name);
    expect(keys).toEqual([...keys].sort());
  });
});
