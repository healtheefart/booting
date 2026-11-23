// docs/generated/db-schema.md 형식 변환(순수 함수). DB에서 읽는 부분은 gen-db-schema.ts에 있다.

export type RelationRow = { name: string; kind: 'table' | 'view'; rlsEnabled: boolean };
export type ColumnRow = { relation: string; name: string; type: string; notNull: boolean; default: string | null };
export type PolicyRow = { relation: string; name: string; command: string };
export type FunctionRow = { name: string; args: string; returns: string; securityDefiner: boolean };

export type SchemaInfo = {
  /** 적용한 마이그레이션 파일 이름(순서대로) */
  migrations: string[];
  relations: RelationRow[];
  columns: ColumnRow[];
  policies: PolicyRow[];
  functions: FunctionRow[];
};

const byName = <T extends { name: string }>(a: T, b: T) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/** 표 칸 안에 넣을 수 있게 | 와 줄바꿈을 처리한 코드 표기 */
function code(s: string): string {
  return '`' + s.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|') + '`';
}

function relationSection(rel: RelationRow, info: SchemaInfo): string[] {
  const lines = [`### \`${rel.name}\``, ''];
  if (rel.kind === 'table') {
    lines.push(`RLS: ${rel.rlsEnabled ? '켜짐' : '**꺼짐**'}`, '');
  }
  lines.push('| 컬럼 | 타입 | null | 기본값 |', '|---|---|---|---|');
  // 컬럼은 정의 순서(입력 순서)를 그대로 둔다.
  for (const c of info.columns.filter((col) => col.relation === rel.name)) {
    lines.push(
      `| ${code(c.name)} | ${code(c.type)} | ${c.notNull ? 'not null' : 'null'} | ${c.default === null ? '' : code(c.default)} |`,
    );
  }
  if (rel.kind === 'table') {
    const policies = info.policies.filter((p) => p.relation === rel.name).sort(byName);
    lines.push('');
    if (policies.length === 0) {
      lines.push('정책: 없음');
    } else {
      lines.push('정책:');
      for (const p of policies) lines.push(`- ${code(p.name)} (${p.command})`);
    }
  }
  lines.push('');
  return lines;
}

export function renderDbSchema(info: SchemaInfo): string {
  const tables = info.relations.filter((r) => r.kind === 'table').sort(byName);
  const views = info.relations.filter((r) => r.kind === 'view').sort(byName);
  const functions = [...info.functions].sort(
    (a, b) => byName(a, b) || (a.args < b.args ? -1 : a.args > b.args ? 1 : 0),
  );

  const lines: string[] = [
    '<!-- 자동 생성 파일이다. 손으로 고치지 말고 `npm run gen:db-schema`로 다시 만든다. -->',
    '# DB 스키마 (public)',
    '',
    '> 자동 생성 문서. 원본은 `supabase/migrations/`이고, PGlite에 마이그레이션을 적용한 뒤 시스템 카탈로그에서 읽었다.',
    '> 마이그레이션을 바꾸면 `npm run gen:db-schema`로 다시 만든다.',
    '',
    '적용한 마이그레이션:',
    ...info.migrations.map((m) => `- \`${m}\``),
    '',
    '## 테이블',
    '',
  ];
  for (const t of tables) lines.push(...relationSection(t, info));
  lines.push('## View', '');
  if (views.length === 0) lines.push('없음', '');
  for (const v of views) lines.push(...relationSection(v, info));
  lines.push('## 함수', '', '| 시그니처 | 반환 | 권한 |', '|---|---|---|');
  for (const f of functions) {
    lines.push(
      `| ${code(`${f.name}(${f.args})`)} | ${code(f.returns)} | ${f.securityDefiner ? 'security definer' : ''} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
