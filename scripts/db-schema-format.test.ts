/**
 * @jest-environment node
 */
import { renderDbSchema, type SchemaInfo } from './db-schema-format';

const info: SchemaInfo = {
  migrations: ['20261123000001_day_key.sql', '20261123000002_profiles.sql'],
  relations: [
    { name: 'public_profiles', kind: 'view', rlsEnabled: false },
    { name: 'profiles', kind: 'table', rlsEnabled: true },
    { name: 'no_rls', kind: 'table', rlsEnabled: false },
  ],
  columns: [
    { relation: 'profiles', name: 'id', type: 'uuid', notNull: true, default: null },
    { relation: 'profiles', name: 'large_text', type: 'boolean', notNull: true, default: 'false' },
    { relation: 'profiles', name: 'nickname', type: 'text', notNull: false, default: null },
    { relation: 'public_profiles', name: 'id', type: 'uuid', notNull: false, default: null },
    { relation: 'no_rls', name: 'note', type: 'text', notNull: false, default: "'a|b'::text" },
  ],
  policies: [
    { relation: 'profiles', name: 'profiles_update_own', command: 'UPDATE' },
    { relation: 'profiles', name: 'profiles_select_own', command: 'SELECT' },
  ],
  functions: [
    { name: 'is_group_member', args: 'gid uuid', returns: 'boolean', securityDefiner: true },
    { name: 'day_key_of', args: 'ts timestamp with time zone', returns: 'date', securityDefiner: false },
  ],
};

describe('renderDbSchema', () => {
  const md = renderDbSchema(info);

  it('SEC: 자동 생성 파일이라는 머리말과 다시 만드는 명령을 단다', () => {
    expect(md.startsWith('<!--')).toBe(true);
    expect(md).toContain('자동 생성');
    expect(md).toContain('npm run gen:db-schema');
    expect(md).toContain('20261123000002_profiles.sql');
  });

  it('SEC: 테이블마다 RLS 켜짐 여부와 정책 이름을 보여 준다', () => {
    expect(md).toMatch(/### `profiles`\n\nRLS: 켜짐/);
    expect(md).toMatch(/### `no_rls`\n\nRLS: \*\*꺼짐\*\*/);
    expect(md).toContain('- `profiles_select_own` (SELECT)');
    expect(md).toContain('- `profiles_update_own` (UPDATE)');
    expect(md).toMatch(/### `no_rls`[\s\S]*정책: 없음/);
  });

  it('SEC: 컬럼의 타입, null 여부, 기본값을 표로 보여 주고 | 는 이스케이프한다', () => {
    expect(md).toContain('| 컬럼 | 타입 | null | 기본값 |');
    expect(md).toContain('| `id` | `uuid` | not null |  |');
    expect(md).toContain('| `large_text` | `boolean` | not null | `false` |');
    expect(md).toContain('| `nickname` | `text` | null |  |');
    expect(md).toContain("`'a\\|b'::text`");
  });

  it('SEC: 테이블과 view를 나누고 이름순으로 정렬한다', () => {
    expect(md.indexOf('### `no_rls`')).toBeLessThan(md.indexOf('### `profiles`'));
    expect(md.indexOf('## 테이블')).toBeLessThan(md.indexOf('## View'));
    expect(md.indexOf('## View')).toBeLessThan(md.indexOf('### `public_profiles`'));
  });

  it('SEC: 함수 시그니처와 security definer 여부를 이름순으로 보여 준다', () => {
    expect(md).toContain('| `day_key_of(ts timestamp with time zone)` | `date` |  |');
    expect(md).toContain('| `is_group_member(gid uuid)` | `boolean` | security definer |');
    expect(md.indexOf('day_key_of(')).toBeLessThan(md.indexOf('is_group_member('));
  });

  it('SEC: 같은 입력이면 같은 출력이다(시각을 넣지 않아 다시 만들어도 diff가 없다)', () => {
    expect(renderDbSchema(info)).toBe(md);
    expect(md.endsWith('\n')).toBe(true);
  });
});
