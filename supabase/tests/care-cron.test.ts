/**
 * 챙겨주기 cron 등록(07-care, Task 8). pg_cron이 없는 PGlite에서는 마이그레이션이 아무것도 하지 않아야 한다.
 * 실제 등록과 1분 주기 발송은 호스팅에서 확인한다(계획 Task 8 Step 3, HUMAN-GATE).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createTestDb, type TestDb } from './helpers/db';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.close();
});

const CRON_SQL = path.resolve(__dirname, '..', 'migrations', '20261123000205_care_cron.sql');
/** 마이그레이션 소스에서 `--` 주석을 뺀 것(주석 속 이름으로 검사가 통과하지 않게) */
const cronSrc = () => fs.readFileSync(CRON_SQL, 'utf8').replace(/--[^\n]*/g, '');

describe('care cron', () => {
  it('CARE-R2: pg_cron이 없으면 care_cron 마이그레이션은 cron 작업을 만들지 않음', async () => {
    const ext = await db.admin.query(`select 1 from pg_catalog.pg_extension where extname = 'pg_cron'`);
    expect(ext.rows).toHaveLength(0);
    const schema = await db.admin.query(`select 1 from pg_catalog.pg_namespace where nspname = 'cron'`);
    expect(schema.rows).toHaveLength(0);
  });

  it('CARE-R3/R5: cron 마이그레이션은 매분 care_tick만 등록하고 일일 생성 작업은 없음', () => {
    const src = cronSrc();
    expect(src).toContain(`cron.schedule('care-tick', '* * * * *', 'select public.care_tick()')`);
    expect(src.match(/cron\.schedule\(/g)).toHaveLength(1);
    expect(src).not.toContain('care-generate-tomorrow');
  });
});
