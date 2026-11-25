import { addMember, makeGroup } from './helpers/fixtures';
import { createTestDb, expectPgError, pgErrorCode as pgCode, type TestDb } from './helpers/db';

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

describe('profiles', () => {
  it('AUTH-R3: auth.users INSERT 시 같은 id profiles 생성(nickname null)', async () => {
    const uid = await db.createUser();
    const r = await db.admin.query<{ nickname: string | null; age: string | null; large_text: boolean }>(
      'select nickname, age_confirmed_at as age, large_text from public.profiles where id = $1',
      [uid],
    );
    expect(r.rows).toEqual([{ nickname: null, age: null, large_text: false }]);
  });

  it("AUTH-R4: 닉네임 ' a ' 거부, 13자 거부, ' 가나 ' 허용(공백 제거 후 저장)", async () => {
    const uid = await db.createUser();
    const call = (n: string) => db.as(uid, (q) => q.query('select public.complete_onboarding($1, null)', [n]));
    await expectPgError(call(' a '), 'invalid_nickname');
    await expectPgError(call('가'.repeat(13)), 'invalid_nickname');
    await expectPgError(call('   '), 'invalid_nickname');
    await call(' 가나 ');
    const r = await db.admin.query<{ nickname: string }>('select nickname from public.profiles where id = $1', [uid]);
    expect(r.rows[0]?.nickname).toBe('가나');
  });

  it('AUTH-R4: complete_onboarding(null) 거부', async () => {
    const uid = await db.createUser();
    await expectPgError(
      db.as(uid, (q) => q.query('select public.complete_onboarding(null, null)')),
      'invalid_nickname',
    );
    const r = await db.admin.query<{ nickname: string | null; age: string | null }>(
      'select nickname, age_confirmed_at as age from public.profiles where id = $1',
      [uid],
    );
    expect(r.rows).toEqual([{ nickname: null, age: null }]);
  });

  it('AUTH-R4: DB 제약이 직접 update도 막는다', async () => {
    const uid = await db.createUser();
    const r = db.as(uid, (q) => q.query(`update public.profiles set nickname = ' x ' where id = $1`, [uid]));
    expect(await pgCode(r)).toBe('23514');
  });

  it('AUTH-R10: 다른 사용자의 profiles update는 0행', async () => {
    const a = await db.createUser({ nickname: '에이', onboarded: true });
    const b = await db.createUser({ nickname: '비비', onboarded: true });
    const r = await db.as(b, (q) => q.query(`update public.profiles set nickname = '바꿈' where id = $1`, [a]));
    expect(r.affectedRows).toBe(0);
    const after = await db.admin.query<{ nickname: string }>('select nickname from public.profiles where id = $1', [a]);
    expect(after.rows[0]?.nickname).toBe('에이');
  });

  it('AUTH-R10: 본인 profiles는 update할 수 있고 id·age_confirmed_at·activity_status는 직접 못 바꾼다', async () => {
    const uid = await db.createUser({ onboarded: true });
    const ok = await db.as(uid, (q) => q.query('update public.profiles set large_text = true where id = $1', [uid]));
    expect(ok.affectedRows).toBe(1);
    expect(
      await pgCode(
        db.as(uid, (q) => q.query('update public.profiles set id = gen_random_uuid() where id = $1', [uid])),
      ),
    ).toBe('42501');
    expect(
      await pgCode(
        db.as(uid, (q) => q.query('update public.profiles set age_confirmed_at = null where id = $1', [uid])),
      ),
    ).toBe('42501');
    expect(
      await pgCode(
        db.as(uid, (q) => q.query(`update public.profiles set activity_status = '{}' where id = $1`, [uid])),
      ),
    ).toBe('42501');
    expect(
      await pgCode(db.as(uid, (q) => q.query('update public.profiles set created_at = now() where id = $1', [uid]))),
    ).toBe('42501');
  });

  it('AUTH-R10: 남의 profiles select 0행(그룹 없음), 본인은 1행', async () => {
    const a = await db.createUser({ onboarded: true });
    const b = await db.createUser({ onboarded: true });
    const r = await db.as(b, (q) => q.query('select id from public.profiles where id = $1', [a]));
    expect(r.rows).toHaveLength(0);
    const mine = await db.as(b, (q) => q.query('select id from public.profiles where id = $1', [b]));
    expect(mine.rows).toHaveLength(1);
  });

  it('AUTH-R10: profiles insert·delete는 앱에서 불가', async () => {
    const uid = await db.createUser();
    expect(await pgCode(db.as(uid, (q) => q.query('delete from public.profiles where id = $1', [uid])))).toBe('42501');
    const still = await db.admin.query('select 1 from public.profiles where id = $1', [uid]);
    expect(still.rows).toHaveLength(1);
    expect(
      await pgCode(db.as(uid, (q) => q.query('insert into public.profiles (id) values (gen_random_uuid())'))),
    ).toBe('42501');
  });

  it('AUTH-R10: 로그인하지 않은(anon) 사용자는 profiles·public_profiles 0행', async () => {
    await db.createUser({ onboarded: true });
    const r = await db.as(null, (q) => q.query('select id from public.profiles'));
    expect(r.rows).toHaveLength(0);
    expect(await pgCode(db.as(null, (q) => q.query('select id from public.public_profiles')))).toBe('42501');
  });

  it('AUTH-R10: public_profiles는 본인 행만(그룹 없음), 컬럼은 id·nickname·avatar_url', async () => {
    const a = await db.createUser({ nickname: '에이', onboarded: true });
    const b = await db.createUser({ nickname: '비비', onboarded: true });
    const r = await db.as(b, (q) => q.query<Record<string, unknown>>('select * from public.public_profiles'));
    expect(r.rows).toEqual([{ id: b, nickname: '비비', avatar_url: null }]);
    expect(r.rows.find((x) => x.id === a)).toBeUndefined();
  });

  it('AUTH-R11: complete_onboarding 후 age_confirmed_at = app_now()', async () => {
    await db.setNow('2026-11-23T01:02:03Z');
    const uid = await db.createUser();
    await db.as(uid, (q) => q.query(`select public.complete_onboarding('온보딩', 'u/avatar.jpg')`));
    const r = await db.admin.query<{ t: string; avatar_url: string }>(
      `select to_char(age_confirmed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as t, avatar_url from public.profiles where id = $1`,
      [uid],
    );
    expect(r.rows[0]).toEqual({ t: '2026-11-23T01:02:03', avatar_url: 'u/avatar.jpg' });
  });

  it('AUTH-R11: anon은 complete_onboarding을 부를 수 없다', async () => {
    expect(await pgCode(db.as(null, (q) => q.query(`select public.complete_onboarding('익명', null)`)))).toBe('42501');
  });
});

describe('Storage avatars', () => {
  it('AUTH-R5: 본인 폴더에만 올릴 수 있고 남의 폴더는 거부', async () => {
    const a = await db.createUser({ onboarded: true });
    const b = await db.createUser({ onboarded: true });
    await db.as(a, (q) =>
      q.query(`insert into storage.objects (bucket_id, name, owner) values ('avatars', $1, $2)`, [
        `${a}/avatar.jpg`,
        a,
      ]),
    );
    expect(
      await pgCode(
        db.as(b, (q) =>
          q.query(`insert into storage.objects (bucket_id, name, owner) values ('avatars', $1, $2)`, [`${a}/x.jpg`, b]),
        ),
      ),
    ).toBe('42501');
  });

  it('AUTH-R5: 남의 아바타 파일을 덮어쓸 수 없다(update 0행)', async () => {
    const a = await db.createUser({ onboarded: true });
    const b = await db.createUser({ onboarded: true });
    await db.admin.query(`insert into storage.objects (bucket_id, name, owner) values ('avatars', $1, $2)`, [
      `${a}/avatar.jpg`,
      a,
    ]);
    const r = await db.as(b, (q) =>
      q.query(`update storage.objects set owner = $2 where bucket_id = 'avatars' and name = $1`, [
        `${a}/avatar.jpg`,
        b,
      ]),
    );
    expect(r.affectedRows).toBe(0);
  });

  it('AUTH-R10: 본인과 같은 그룹 멤버는 아바타를 읽고, 다른 그룹 사용자와 anon은 못 읽는다', async () => {
    const a = await db.createUser({ nickname: '에이', onboarded: true });
    const gid = await makeGroup(db, a);
    const mate = await addMember(db, gid, a);
    const stranger = await db.createUser({ onboarded: true });
    await makeGroup(db, stranger, '남의집');
    const loner = await db.createUser({ onboarded: true }); // 그룹 없음
    await db.admin.query(`insert into storage.objects (bucket_id, name, owner) values ('avatars', $1, $2)`, [
      `${a}/avatar.jpg`,
      a,
    ]);
    const read = (uid: string | null) =>
      db.as(uid, (q) =>
        q.query(`select 1 from storage.objects where bucket_id = 'avatars' and name = $1`, [`${a}/avatar.jpg`]),
      );
    expect((await read(a)).rows).toHaveLength(1); // 본인
    expect((await read(mate)).rows).toHaveLength(1); // 같은 그룹
    expect((await read(stranger)).rows).toHaveLength(0); // 다른 그룹
    expect((await read(loner)).rows).toHaveLength(0); // 그룹 없음
    expect((await read(null)).rows).toHaveLength(0); // anon
  });

  it('AUTH-R10: 그룹이 없는 본인도 자기 아바타는 읽는다', async () => {
    const a = await db.createUser({ onboarded: true });
    await db.admin.query(`insert into storage.objects (bucket_id, name, owner) values ('avatars', $1, $2)`, [
      `${a}/avatar.jpg`,
      a,
    ]);
    const r = await db.as(a, (q) =>
      q.query(`select 1 from storage.objects where bucket_id = 'avatars' and name = $1`, [`${a}/avatar.jpg`]),
    );
    expect(r.rows).toHaveLength(1);
  });

  it('AUTH-R10: 과거 멤버의 아바타도 내가 현재 멤버인 그룹이면 읽는다', async () => {
    const owner = await db.createUser({ onboarded: true });
    const gid = await makeGroup(db, owner);
    const past = await addMember(db, gid, owner);
    await db.as(past, (q) => q.query('select public.leave_group($1)', [gid]));
    await db.admin.query(`insert into storage.objects (bucket_id, name, owner) values ('avatars', $1, $2)`, [
      `${past}/avatar.jpg`,
      past,
    ]);
    const read = (uid: string) =>
      db.as(uid, (q) =>
        q.query(`select 1 from storage.objects where bucket_id = 'avatars' and name = $1`, [`${past}/avatar.jpg`]),
      );
    expect((await read(owner)).rows).toHaveLength(1); // 나간 멤버 이름·아바타 표시용(GRP-R16)
  });

  it('AUTH-R10: uuid가 아닌 폴더의 객체는 오류 없이 읽기 거부', async () => {
    const a = await db.createUser({ onboarded: true });
    await db.admin.query(`insert into storage.objects (bucket_id, name) values ('avatars', 'not-a-uuid/avatar.jpg')`);
    const r = await db.as(a, (q) =>
      q.query(`select 1 from storage.objects where bucket_id = 'avatars' and name = 'not-a-uuid/avatar.jpg'`),
    );
    expect(r.rows).toHaveLength(0);
  });

  it('AUTH-R5: avatars 버킷은 2MB, image/jpeg·image/png만', async () => {
    const r = await db.admin.query<{ file_size_limit: number; allowed_mime_types: string[] }>(
      `select file_size_limit::int as file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars'`,
    );
    expect(r.rows).toEqual([{ file_size_limit: 2 * 1024 * 1024, allowed_mime_types: ['image/jpeg', 'image/png'] }]);
  });

  it('AUTH-R5: avatars 버킷은 비공개', async () => {
    const r = await db.admin.query<{ public: boolean }>(`select public from storage.buckets where id = 'avatars'`);
    expect(r.rows).toEqual([{ public: false }]);
  });
});
