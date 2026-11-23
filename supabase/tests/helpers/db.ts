/**
 * test:db 하네스. 새 PGlite에 stubs.sql → supabase/migrations/*.sql(파일 이름 순)을 적용한다.
 * 마이그레이션은 호스팅 Supabase에 그대로 db push하는 파일이라, 테스트 전용 코드는 이 폴더에만 둔다.
 */
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type Queryable = Pick<Transaction, 'query' | 'exec'>;

export type TestDb = {
  /** 슈퍼유저 연결(= service_role 흉내, RLS 무시) */
  admin: Queryable;
  createUser(opts?: { nickname?: string; onboarded?: boolean; meta?: Record<string, unknown> }): Promise<string>;
  /** 트랜잭션 안에서 authenticated(uid) 또는 anon(null)으로 실행한다. 성공하면 커밋, 예외면 롤백 */
  as<T>(uid: string | null, fn: (q: Queryable) => Promise<T>): Promise<T>;
  /** public.app_now()가 돌려줄 시각을 고정한다. null이면 해제(실제 now()) */
  setNow(iso: string | null): Promise<void>;
  /**
   * 기록 INSERT(참여자 본인으로). 실패하면 DB 예외를 그대로 던진다.
   * video_path·thumb_path는 규칙대로({group_id}/{challenge_id}/{id}.mp4|.jpg) 자동으로 채운다.
   * videoPath·thumbPath를 주면(null 포함) 그 값을 그대로 넣는다(잘못된 경로 검사용).
   */
  insertRecord(
    uid: string,
    challengeId: string,
    opts: {
      capturedAt: string;
      values?: Record<string, unknown>;
      id?: string;
      durationMs?: number;
      videoPath?: string | null;
      thumbPath?: string | null;
    },
  ): Promise<string>;
  close(): Promise<void>;
};

const ROOT = path.resolve(__dirname, '..', '..');
const STUBS = path.join(__dirname, 'stubs.sql');
const MIGRATIONS = path.join(ROOT, 'migrations');

function migrationFiles(): string[] {
  if (!fs.existsSync(MIGRATIONS)) return [];
  return fs
    .readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => path.join(MIGRATIONS, f));
}

export async function createTestDb(): Promise<TestDb> {
  const pg = new PGlite();
  await pg.exec(fs.readFileSync(STUBS, 'utf8'));
  for (const file of migrationFiles()) {
    try {
      await pg.exec(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      throw new Error(`마이그레이션 적용 실패: ${path.basename(file)}: ${(e as Error).message}`);
    }
  }

  const as: TestDb['as'] = (uid, fn) =>
    pg.transaction(async (tx) => {
      await tx.exec(uid ? 'set local role authenticated' : 'set local role anon');
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [
        uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : '',
      ]);
      return fn(tx);
    });

  let counter = 0;

  return {
    admin: pg,
    as,
    async createUser(opts = {}) {
      counter += 1;
      const r = await pg.query<{ id: string }>(
        `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id::text`,
        [`user${counter}@test.local`, JSON.stringify(opts.meta ?? {})],
      );
      const id = r.rows[0]!.id;
      if (opts.onboarded || opts.nickname) {
        await pg.query(
          `update public.profiles set nickname = $2, age_confirmed_at = case when $3 then now() else null end where id = $1`,
          [id, opts.nickname ?? `사용자${counter}`, opts.onboarded ?? false],
        );
      }
      return id;
    },
    async setNow(iso) {
      await pg.query(`select set_config('app.now', $1, false)`, [iso ?? '']);
    },
    async insertRecord(uid, challengeId, opts) {
      const id = opts.id ?? randomUUID();
      // 경로용 group_id만 관리자로 읽고, INSERT는 사용자 권한(RLS·트리거)으로 한다.
      const g = await pg.query<{ group_id: string }>(`select group_id::text from public.challenges where id = $1`, [
        challengeId,
      ]);
      const prefix = `${g.rows[0]?.group_id ?? 'none'}/${challengeId}/${id}`;
      await as(uid, (q) =>
        q.query(
          `insert into public.records (id, challenge_id, duration_ms, captured_at, "values", video_path, thumb_path)
           values ($1, $2, $3, $4, $5, $6, $7)
           on conflict (id) do nothing`,
          [
            id,
            challengeId,
            opts.durationMs ?? 3000,
            opts.capturedAt,
            JSON.stringify(opts.values ?? {}),
            opts.videoPath === undefined ? `${prefix}.mp4` : opts.videoPath,
            opts.thumbPath === undefined ? `${prefix}.jpg` : opts.thumbPath,
          ],
        ),
      );
      return id;
    },
    close: () => pg.close(),
  };
}

/** p가 message = code인 DB 예외로 실패하는지 확인한다 */
export async function expectPgError(p: Promise<unknown>, code: string): Promise<void> {
  let caught: unknown;
  try {
    await p;
  } catch (e) {
    caught = e;
  }
  if (caught === undefined) throw new Error(`'${code}' 예외를 기대했는데 성공했어요`);
  const message = (caught as { message?: string }).message;
  if (message !== code) throw new Error(`'${code}' 예외를 기대했는데 '${message}'`);
}

/** p가 실패하면 Postgres SQLSTATE(예: 42501 권한, 23514 check)를, 성공하면 undefined를 돌려준다 */
export async function pgErrorCode(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
    return undefined;
  } catch (e) {
    return (e as { code?: string }).code;
  }
}
