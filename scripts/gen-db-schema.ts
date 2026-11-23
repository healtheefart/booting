// docs/generated/db-schema.md를 만든다. 실행: npm run gen:db-schema
//
// test:db 하네스(supabase/tests/helpers/db.ts)와 같은 순서로 새 PGlite에
// supabase/tests/helpers/stubs.sql(auth·storage 흉내) → supabase/migrations/*.sql(파일 이름 순)을 적용하고,
// public 스키마를 시스템 카탈로그에서 읽어 마크다운으로 쓴다. Docker·Supabase CLI가 없어도 돈다.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { renderDbSchema, type ColumnRow, type FunctionRow, type PolicyRow, type RelationRow } from './db-schema-format';

const ROOT = path.resolve(__dirname, '..');
const STUBS = path.join(ROOT, 'supabase', 'tests', 'helpers', 'stubs.sql');
const MIGRATIONS = path.join(ROOT, 'supabase', 'migrations');
const OUT = path.join(ROOT, 'docs', 'generated', 'db-schema.md');

async function main(): Promise<void> {
  const migrations = fs
    .readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const pg = new PGlite();
  await pg.exec(fs.readFileSync(STUBS, 'utf8'));
  for (const file of migrations) {
    try {
      await pg.exec(fs.readFileSync(path.join(MIGRATIONS, file), 'utf8'));
    } catch (e) {
      throw new Error(`마이그레이션 적용 실패: ${file}: ${(e as Error).message}`);
    }
  }

  const relations = await pg.query<{ name: string; kind: string; rls: boolean }>(`
    select c.relname as name, case when c.relkind = 'v' then 'view' else 'table' end as kind, c.relrowsecurity as rls
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v')
    order by c.relname`);

  const columns = await pg.query<ColumnRow & { notnull: boolean; def: string | null }>(`
    select c.relname as relation, a.attname as name, format_type(a.atttypid, a.atttypmod) as type,
           a.attnotnull as notnull, pg_get_expr(d.adbin, d.adrelid) as def
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v') and a.attnum > 0 and not a.attisdropped
    order by c.relname, a.attnum`);

  const policies = await pg.query<PolicyRow>(`
    select tablename as relation, policyname as name, cmd as command
    from pg_policies where schemaname = 'public'
    order by tablename, policyname`);

  const functions = await pg.query<{ name: string; args: string; returns: string; secdef: boolean }>(`
    select p.proname as name, pg_get_function_identity_arguments(p.oid) as args,
           pg_get_function_result(p.oid) as returns, p.prosecdef as secdef
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
    order by p.proname, args`);

  await pg.close();

  const md = renderDbSchema({
    migrations,
    relations: relations.rows.map((r): RelationRow => ({
      name: r.name,
      kind: r.kind === 'view' ? 'view' : 'table',
      rlsEnabled: r.rls,
    })),
    columns: columns.rows.map((c) => ({
      relation: c.relation,
      name: c.name,
      type: c.type,
      notNull: c.notnull,
      default: c.def,
    })),
    policies: policies.rows,
    functions: functions.rows.map((f): FunctionRow => ({
      name: f.name,
      args: f.args,
      returns: f.returns,
      securityDefiner: f.secdef,
    })),
  });
  fs.writeFileSync(OUT, md);
  console.log(
    `${path.relative(ROOT, OUT)}: 마이그레이션 ${migrations.length}개, 테이블·view ${relations.rows.length}개, 함수 ${functions.rows.length}개`,
  );
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
