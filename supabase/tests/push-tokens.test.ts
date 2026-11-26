import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterEach(async () => {
  await db.setNow(null);
});
afterAll(async () => {
  await db.close();
});

let seq = 0;
const tok = () => `ExponentPushToken[test-${++seq}]`;

const register = (uid: string, token: string, platform = 'ios', previous: string | null = null) =>
  db.as(uid, (q) => q.query('select public.register_push_token($1, $2, $3)', [token, platform, previous]));

const tokensOf = async (uid: string) =>
  (
    await db.admin.query<{ token: string; platform: string }>(
      'select token, platform from public.push_tokens where user_id = $1 order by token',
      [uid],
    )
  ).rows;

const ownerOf = async (token: string) =>
  (
    await db.admin.query<{ user_id: string }>(
      'select user_id::text as user_id from public.push_tokens where token = $1',
      [token],
    )
  ).rows.map((r) => r.user_id);

describe('등록', () => {
  it('AUTH-R7: 한 사용자가 토큰 2개(두 기기)를 가짐', async () => {
    const a = await db.createUser({ onboarded: true });
    const t1 = tok();
    const t2 = 'ExpoPushToken[second-device]';
    await register(a, t1, 'ios');
    await register(a, t2, 'android');
    const rows = (await tokensOf(a)).sort((x, y) => x.platform.localeCompare(y.platform));
    expect(rows).toEqual([
      { token: t2, platform: 'android' },
      { token: t1, platform: 'ios' },
    ]);
  });

  it('AUTH-R7: 같은 토큰을 다른 사용자가 등록하면 소유자가 옮겨지고 행은 1개', async () => {
    const a = await db.createUser({ onboarded: true });
    const b = await db.createUser({ onboarded: true });
    const t = tok();
    await register(a, t, 'ios');
    await register(b, t, 'android');
    expect(await ownerOf(t)).toEqual([b]);
    expect(await tokensOf(b)).toEqual([{ token: t, platform: 'android' }]);
    expect(await tokensOf(a)).toEqual([]);
  });

  it('AUTH-R7: p_previous_token(본인 것)은 지워지고, 남의 토큰을 previous로 넘겨도 그대로 남음', async () => {
    const a = await db.createUser({ onboarded: true });
    const b = await db.createUser({ onboarded: true });
    const old = tok();
    const fresh = tok();
    const others = tok();
    await register(a, old);
    await register(b, others);

    await register(a, fresh, 'ios', old);
    expect(await tokensOf(a)).toEqual([{ token: fresh, platform: 'ios' }]);

    const fresh2 = tok();
    await register(a, fresh2, 'ios', others);
    expect(await ownerOf(others)).toEqual([b]);
    expect((await tokensOf(a)).map((r) => r.token).sort()).toEqual([fresh, fresh2].sort());
  });

  it("AUTH-R7: 'abc'·빈 값은 invalid_push_token, platform 'web' 거부", async () => {
    const a = await db.createUser({ onboarded: true });
    await expectPgError(register(a, 'abc'), 'invalid_push_token');
    await expectPgError(register(a, ''), 'invalid_push_token');
    await expectPgError(register(a, null as unknown as string), 'invalid_push_token');
    await expectPgError(register(a, 'ExponentPushToken[]'), 'invalid_push_token');
    await expectPgError(register(a, tok(), 'web'), 'invalid_push_token');
    expect(await tokensOf(a)).toEqual([]);
    // check 제약이 직접 쓰기도 막는다
    expect(
      await pgErrorCode(
        db.admin.query(`insert into public.push_tokens (token, user_id, platform) values ('abc', $1, 'ios')`, [a]),
      ),
    ).toBe('23514');
  });

  it('AUTH-R7: 토큰은 200자까지, 201자는 invalid_push_token이고 직접 쓰기도 check로 거부', async () => {
    const a = await db.createUser({ onboarded: true });
    const wrap = (n: number) => `ExponentPushToken[${'x'.repeat(n - 'ExponentPushToken[]'.length)}]`;
    const ok = wrap(200);
    const tooLong = wrap(201);
    expect(ok.length).toBe(200);
    expect(tooLong.length).toBe(201);
    await register(a, ok);
    await expectPgError(register(a, tooLong), 'invalid_push_token');
    expect((await tokensOf(a)).map((r) => r.token)).toEqual([ok]);
    expect(
      await pgErrorCode(
        db.admin.query(`insert into public.push_tokens (token, user_id, platform) values ($1, $2, 'ios')`, [
          tooLong,
          a,
        ]),
      ),
    ).toBe('23514');
  });

  it('AUTH-R7: 11번째 등록 시 updated_at이 가장 오래된 토큰이 지워져 10개로 맞춰짐', async () => {
    const a = await db.createUser({ onboarded: true });
    const b = await db.createUser({ onboarded: true });
    const othersToken = tok();
    await register(b, othersToken);
    const tokens: string[] = [];
    for (let i = 0; i < 11; i += 1) {
      await db.setNow(`2026-11-23T01:00:${String(i).padStart(2, '0')}Z`);
      const t = tok();
      tokens.push(t);
      await register(a, t);
    }
    const mine = (await tokensOf(a)).map((r) => r.token).sort();
    expect(mine).toHaveLength(10);
    expect(mine).toEqual(tokens.slice(1).sort());
    // 다른 사용자의 토큰은 건드리지 않는다
    expect(await ownerOf(othersToken)).toEqual([b]);
  });

  it('AUTH-R7: 상한 정리에서 updated_at이 같으면 token 순으로 오래된 것부터 지움', async () => {
    const a = await db.createUser({ onboarded: true });
    await db.setNow('2026-11-23T02:00:00Z');
    const names = Array.from({ length: 11 }, (_, i) => `ExponentPushToken[tie-${String(i).padStart(2, '0')}]`);
    // 같은 시각에 거꾸로 등록해도 token이 가장 작은 것이 지워진다
    for (const t of [...names].reverse()) await register(a, t);
    expect((await tokensOf(a)).map((r) => r.token)).toEqual(names.slice(1));
  });

  it('AUTH-R7: 로그인하지 않으면 register_push_token 불가', async () => {
    expect(
      await pgErrorCode(db.as(null, (q) => q.query('select public.register_push_token($1, $2)', [tok(), 'ios']))),
    ).toBe('42501');
  });
});

describe('로그아웃과 본인만', () => {
  it('AUTH-R9: 본인 토큰 delete는 1행, 다른 기기 토큰은 남음', async () => {
    const a = await db.createUser({ onboarded: true });
    const thisDevice = tok();
    const otherDevice = tok();
    await register(a, thisDevice);
    await register(a, otherDevice, 'android');
    const r = await db.as(a, (q) => q.query('delete from public.push_tokens where token = $1', [thisDevice]));
    expect(r.affectedRows).toBe(1);
    expect(await tokensOf(a)).toEqual([{ token: otherDevice, platform: 'android' }]);
  });

  it('AUTH-R10: 같은 그룹 멤버도 남의 push_tokens select·update·delete 0행', async () => {
    const a = await db.createUser({ onboarded: true });
    const b = await db.createUser({ onboarded: true });
    await db.seedGroup(a, [b]);
    const t = tok();
    await register(a, t);

    await db.as(b, async (q) => {
      expect((await q.query('select * from public.push_tokens where token = $1', [t])).rows).toEqual([]);
      expect(
        (await q.query(`update public.push_tokens set platform = 'android' where token = $1`, [t])).affectedRows,
      ).toBe(0);
      expect((await q.query('delete from public.push_tokens where token = $1', [t])).affectedRows).toBe(0);
    });
    expect(await tokensOf(a)).toEqual([{ token: t, platform: 'ios' }]);
  });

  it('AUTH-R10: 본인 행이라도 token·user_id update는 42501, platform은 바뀜', async () => {
    const a = await db.createUser({ onboarded: true });
    const b = await db.createUser({ onboarded: true });
    const t = tok();
    await register(a, t, 'ios');

    expect(
      await pgErrorCode(
        db.as(a, (q) => q.query('update public.push_tokens set token = $2 where token = $1', [t, tok()])),
      ),
    ).toBe('42501');
    expect(
      await pgErrorCode(
        db.as(a, (q) => q.query('update public.push_tokens set user_id = $2 where token = $1', [t, b])),
      ),
    ).toBe('42501');
    const r = await db.as(a, (q) =>
      q.query(`update public.push_tokens set platform = 'android' where token = $1`, [t]),
    );
    expect(r.affectedRows).toBe(1);
    expect(await tokensOf(a)).toEqual([{ token: t, platform: 'android' }]);
    expect(await ownerOf(t)).toEqual([a]);
  });

  it('AUTH-R10: 직접 insert 거부', async () => {
    const a = await db.createUser({ onboarded: true });
    const code = await pgErrorCode(
      db.as(a, (q) =>
        q.query(`insert into public.push_tokens (token, user_id, platform) values ($1, $2, 'ios')`, [tok(), a]),
      ),
    );
    expect(code).toBe('42501');
  });
});

describe('오프라인 로그아웃 뒤 다시 지우기(#103)', () => {
  const forget = (uid: string | null, token: string | null, userId: string | null) =>
    db.as(uid, (q) => q.query('select public.forget_push_token($1, $2) as r', [token, userId]));

  it('AUTH-R9: forget_push_token은 로그인 없이 토큰·사용자가 맞는 행만 지움', async () => {
    const a = await db.createUser({ onboarded: true });
    const thisDevice = tok();
    const otherDevice = tok();
    await register(a, thisDevice);
    await register(a, otherDevice, 'android');
    await forget(null, thisDevice, a);
    expect(await tokensOf(a)).toEqual([{ token: otherDevice, platform: 'android' }]);
    // 이미 없는 토큰을 다시 불러도 오류 없이 끝난다(재시도해도 안전)
    await forget(null, thisDevice, a);
    expect(await tokensOf(a)).toEqual([{ token: otherDevice, platform: 'android' }]);
  });

  it('AUTH-R9: forget_push_token은 토큰이나 사용자가 다르면 아무것도 지우지 않음(소유자가 바뀐 토큰 포함)', async () => {
    const a = await db.createUser({ onboarded: true });
    const b = await db.createUser({ onboarded: true });
    const t = tok();
    const tb = tok();
    await register(a, t);
    await register(b, tb);
    await forget(null, t, b);
    await forget(null, tok(), a);
    await forget(null, null, a);
    await forget(null, t, null);
    expect(await ownerOf(t)).toEqual([a]);
    expect(await ownerOf(tb)).toEqual([b]);
    // a가 오프라인 로그아웃한 뒤 b가 같은 기기에서 로그인해 토큰 소유자가 b로 옮겨졌으면 a의 지우기는 b 행을 지우지 않는다
    await register(b, t);
    await forget(null, t, a);
    expect(await ownerOf(t)).toEqual([b]);
    // 로그인한 상태(다른 사용자 세션)로 불러도 같은 규칙
    await forget(a, t, a);
    expect(await ownerOf(t)).toEqual([b]);
  });

  it('AUTH-R10: forget_push_token은 결과를 돌려주지 않고 anon은 push_tokens를 직접 읽거나 지울 수 없음', async () => {
    const a = await db.createUser({ onboarded: true });
    const t = tok();
    await register(a, t);
    const hit = await forget(null, tok(), a);
    expect(hit.rows).toEqual([{ r: '' }]);
    expect(await pgErrorCode(db.as(null, (q) => q.query('select * from public.push_tokens')))).toBe('42501');
    expect(await pgErrorCode(db.as(null, (q) => q.query('delete from public.push_tokens where token = $1', [t])))).toBe(
      '42501',
    );
    expect(await ownerOf(t)).toEqual([a]);
  });
});
