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

/** db-schema.md에서 테이블·view마다 열 이름을 읽는다(이름순). */
function schemaColumns(md: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const section of md.split(/^### /m).slice(1)) {
    const name = /^`(\w+)`/.exec(section)?.[1];
    if (!name) continue;
    out[name] = [...section.matchAll(/^\| `(\w+)` \| `[^`]*` \| (?:not null|null) \|/gm)].map((m) => m[1]!).sort();
  }
  return out;
}

/** database.types.ts의 public 스키마에서 한 테이블·view의 Row 키를 읽는다(이름순). 없으면 빈 배열. */
function rowKeys(types: string, name: string): string[] {
  const m = new RegExp(`\\n      ${name}: \\{\\n        Row: \\{\\n([\\s\\S]*?)\\n        \\};`).exec(types);
  if (!m) return [];
  return [...m[1]!.matchAll(/^ {10}(\w+): /gm)].map((k) => k[1]!).sort();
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

  // 열을 더하는 마이그레이션 뒤 타입을 다시 만들지 않으면 실패한다(#237 records.memo).
  it('database.types.ts의 테이블·view Row 열이 db-schema.md 열과 같다', () => {
    const types = read('src/lib/database.types.ts');
    const docColumns = schemaColumns(read('docs/generated/db-schema.md'));
    const mismatched = Object.entries(docColumns)
      .map(([name, cols]) => ({ name, doc: cols, types: rowKeys(types, name) }))
      .filter((r) => JSON.stringify(r.doc) !== JSON.stringify(r.types));
    expect(mismatched).toEqual([]);
  });

  // supabase gen types는 키를 이름순으로 쓴다. 순서가 어긋나면 손으로 고친 것이다(#94).
  it.each(['Tables', 'Views', 'Functions'])('database.types.ts의 %s 키가 생성기 순서(이름순)다', (name) => {
    const keys = typesSection(read('src/lib/database.types.ts'), name);
    expect(keys).toEqual([...keys].sort());
  });
});
