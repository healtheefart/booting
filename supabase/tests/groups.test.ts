import { createTestDb, expectPgError, pgErrorCode, type TestDb } from './helpers/db';
import { acceptInvite, addMember, makeGroup, makeInvite } from './helpers/fixtures';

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

const onboarded = (nickname?: string) => db.createUser({ nickname, onboarded: true });

const messagesOf = async (gid: string) =>
  (
    await db.admin.query<{
      body: string;
      ref_type: string | null;
      ref_id: string | null;
      system_kind: string;
      type: string;
    }>(
      `select body, ref_type, ref_id::text as ref_id, system_kind, type from public.messages where group_id = $1 order by created_at, id`,
      [gid],
    )
  ).rows;

describe('그룹 만들기', () => {
  it('GRP-R1: create_group이 owner 멤버를 같이 만든다', async () => {
    const uid = await onboarded();
    const gid = await makeGroup(db, uid, '  우리 가족  ');
    const g = await db.admin.query<{ name: string; created_by: string }>(
      'select name, created_by::text as created_by from public.groups where id = $1',
      [gid],
    );
    expect(g.rows).toEqual([{ name: '우리 가족', created_by: uid }]);
    const m = await db.admin.query<{ role: string; left_at: string | null; chat_muted: boolean }>(
      'select role, left_at, chat_muted from public.group_members where group_id = $1',
      [gid],
    );
    expect(m.rows).toEqual([{ role: 'owner', left_at: null, chat_muted: false }]);
  });

  it('GRP-R17: 이름 공백만·21자 거부(invalid_group_name), 20자 허용', async () => {
    const uid = await onboarded();
    await expectPgError(makeGroup(db, uid, '   '), 'invalid_group_name');
    await expectPgError(makeGroup(db, uid, '가'.repeat(21)), 'invalid_group_name');
    await expectPgError(makeGroup(db, uid, null as unknown as string), 'invalid_group_name');
    await makeGroup(db, uid, '가'.repeat(20));
  });

  it('GRP-R17: groups.name check 제약이 직접 쓰기도 막는다', async () => {
    const uid = await onboarded();
    const code = await pgErrorCode(
      db.admin.query(`insert into public.groups (name, created_by) values ('  ', $1)`, [uid]),
    );
    expect(code).toBe('23514');
  });

  it('GRP-R12: 그룹당 현재 owner는 한 명(부분 unique 인덱스)', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a);
    const code = await pgErrorCode(
      db.admin.query(`update public.group_members set role = 'owner' where group_id = $1 and user_id = $2`, [gid, b]),
    );
    expect(code).toBe('23505');
  });

  it('GRP-R1: 로그인하지 않으면 create_group 불가', async () => {
    expect(await pgErrorCode(db.as(null, (q) => q.query(`select public.create_group('익명')`)))).toBe('42501');
  });
});

describe('멤버만 접근', () => {
  it('GRP-R3: 비멤버는 groups·group_members·group_invites·messages 0행', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    await makeInvite(db, a, gid);
    await addMember(db, gid, a);
    const outsider = await onboarded();
    await makeGroup(db, outsider, '다른 그룹');
    for (const table of ['groups', 'group_members', 'group_invites', 'messages']) {
      const col = table === 'groups' ? 'id' : 'group_id';
      const r = await db.as(outsider, (q) => q.query(`select 1 from public.${table} where ${col} = $1`, [gid]));
      expect({ table, n: r.rows.length }).toEqual({ table, n: 0 });
    }
    // 멤버는 보인다
    const mine = await db.as(a, (q) => q.query('select 1 from public.messages where group_id = $1', [gid]));
    expect(mine.rows.length).toBeGreaterThan(0);
  });

  it('GRP-R4: 멤버도 group_invites에 직접 insert할 수 없다(create_invite로만, ADR-0015)', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const sql = `insert into public.group_invites (group_id, code, created_by, expires_at) values ('${gid}', 'AAAAAAAAAAAA', '${a}', now() + interval '100 years')`;
    expect(await pgErrorCode(db.as(a, (q) => q.query(sql)))).toBe('42501');
  });

  it('GRP-R3: 비멤버는 groups·group_members·group_invites·messages에 쓸 수 없다', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const outsider = await onboarded();
    const tries = [
      `insert into public.group_members (group_id, user_id, role) values ('${gid}', '${outsider}', 'member')`,
      `insert into public.group_invites (group_id, code, created_by, expires_at) values ('${gid}', 'AAAAAAAAAAAA', '${outsider}', now() + interval '100 years')`,
      `insert into public.messages (group_id, sender_id, type, body) values ('${gid}', '${outsider}', 'text', '안녕')`,
      `insert into public.groups (name, created_by) values ('몰래', '${outsider}')`,
    ];
    for (const sql of tries) {
      expect({ sql, code: await pgErrorCode(db.as(outsider, (q) => q.query(sql))) }).toEqual({ sql, code: '42501' });
    }
    const upd = await db.as(outsider, (q) => q.query(`update public.groups set name = '해킹' where id = $1`, [gid]));
    expect(upd.affectedRows).toBe(0);
    const upd2 = await db.as(outsider, (q) =>
      q.query(`update public.group_members set role = 'member' where group_id = $1`, [gid]),
    );
    expect(upd2.affectedRows).toBe(0);
    const del = await db.as(outsider, (q) => q.query(`delete from public.group_members where group_id = $1`, [gid]));
    expect(del.affectedRows).toBe(0);
  });

  // M2(20261123000102_chat_write)부터 멤버는 본인 text 메시지만 넣을 수 있다(chat.test.ts). system 메시지는 여전히 못 넣는다.
  it('GRP-R3: 멤버도 group_members를 직접 바꾸거나 system 메시지를 직접 넣을 수 없다', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const upd = await db.as(a, (q) =>
      q.query(`update public.group_members set chat_muted = true where group_id = $1 and user_id = $2`, [gid, a]),
    );
    expect(upd.affectedRows).toBe(0);
    const code = await pgErrorCode(
      db.as(a, (q) =>
        q.query(`insert into public.messages (group_id, sender_id, type, body) values ($1, $2, 'system', '안녕')`, [
          gid,
          a,
        ]),
      ),
    );
    expect(code).toBe('42501');
  });

  it('GRP-R3: 비멤버가 create_invite를 부르면 not_member', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    await expectPgError(makeInvite(db, await onboarded(), gid), 'not_member');
  });

  it("GRP-R14: storage_deletions.bucket은 'records'·'avatars'만 받는다", async () => {
    await db.admin.query(
      `insert into public.storage_deletions (bucket, path) values ('records', 'a'), ('avatars', 'b')`,
    );
    expect(
      await pgErrorCode(db.admin.query(`insert into public.storage_deletions (bucket, path) values ('recordz', 'c')`)),
    ).toBe('23514');
  });

  it('GRP-R3: storage_deletions와 내부 함수는 앱에서 접근 불가', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    expect(await pgErrorCode(db.as(a, (q) => q.query('select * from public.storage_deletions')))).toBe('42501');
    expect(
      await pgErrorCode(
        db.as(a, (q) => q.query(`select public.post_system_message($1, '가짜', null, null, 'notice')`, [gid])),
      ),
    ).toBe('42501');
    expect(await pgErrorCode(db.as(a, (q) => q.query(`select public.succeed_owner($1)`, [gid])))).toBe('42501');
  });
});

describe('초대', () => {
  it('GRP-R4: 초대 코드 12자, expires_at = app_now()+7일, 누를 때마다 다른 코드', async () => {
    await db.setNow('2026-11-23T00:00:00Z');
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const c1 = await makeInvite(db, a, gid);
    const c2 = await makeInvite(db, a, gid);
    expect(c1).toMatch(/^[0-9A-Za-z]{12}$/);
    expect(c2).toMatch(/^[0-9A-Za-z]{12}$/);
    expect(c1).not.toBe(c2);
    const r = await db.admin.query<{ t: string }>(
      `select to_char(expires_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') as t from public.group_invites where code = $1`,
      [c1],
    );
    expect(r.rows[0]?.t).toBe('2026-11-30T00:00:00');
  });

  it('GRP-R4: 같은 코드로 3명 가입', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const code = await makeInvite(db, a, gid);
    for (let i = 0; i < 3; i += 1) {
      expect(await acceptInvite(db, await onboarded(), code)).toBe(gid);
    }
    const n = await db.admin.query<{ n: number }>(
      'select count(*)::int as n from public.group_members where group_id = $1 and left_at is null',
      [gid],
    );
    expect(n.rows[0]?.n).toBe(4);
  });

  it('GRP-R4: random_code는 base62 길이 len', async () => {
    const r = await db.admin.query<{ c: string }>('select public.random_code(12) as c');
    expect(r.rows[0]?.c).toMatch(/^[0-9A-Za-z]{12}$/);
  });

  it('GRP-R6: preview_invite는 비멤버에게도 이름·인원·만료 여부를 보여 준다', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a, '미리보기');
    await addMember(db, gid, a);
    const code = await makeInvite(db, a, gid);
    const r = await db.as(await onboarded(), (q) =>
      q.query<{ group_id: string; name: string; member_count: number; expired: boolean }>(
        'select group_id::text as group_id, name, member_count, expired from public.preview_invite($1)',
        [code],
      ),
    );
    expect(r.rows).toEqual([{ group_id: gid, name: '미리보기', member_count: 2, expired: false }]);
  });

  it('GRP-R7: preview_invite는 없는 코드면 빈 결과, 만료면 expired true', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const code = await makeInvite(db, a, gid);
    const viewer = await onboarded();
    const none = await db.as(viewer, (q) => q.query('select * from public.preview_invite($1)', ['zzzzzzzzzzzz']));
    expect(none.rows).toHaveLength(0);
    await db.setNow(new Date(Date.now() + 8 * 86400_000).toISOString());
    const exp = await db.as(viewer, (q) =>
      q.query<{ expired: boolean }>('select expired from public.preview_invite($1)', [code]),
    );
    expect(exp.rows).toEqual([{ expired: true }]);
  });

  it('GRP-R6: 이미 멤버면 같은 group_id 반환, 행 늘지 않음', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const code = await makeInvite(db, a, gid);
    const b = await onboarded();
    expect(await acceptInvite(db, b, code)).toBe(gid);
    expect(await acceptInvite(db, b, code)).toBe(gid);
    expect(await acceptInvite(db, a, code)).toBe(gid);
    const n = await db.admin.query<{ n: number }>(
      'select count(*)::int as n from public.group_members where group_id = $1',
      [gid],
    );
    expect(n.rows[0]?.n).toBe(2);
    const joins = (await messagesOf(gid)).filter((m) => m.body.endsWith('들어왔어요'));
    expect(joins).toHaveLength(1);
  });

  it('GRP-R7: 없는 코드 invite_not_found, 만료 invite_expired', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const code = await makeInvite(db, a, gid);
    const b = await onboarded();
    await expectPgError(acceptInvite(db, b, 'zzzzzzzzzzzz'), 'invite_not_found');
    await db.setNow(new Date(Date.now() + 8 * 86400_000).toISOString());
    await expectPgError(acceptInvite(db, b, code), 'invite_expired');
  });

  it('GRP-R8: 30명이면 group_full', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const code = await makeInvite(db, a, gid);
    for (let i = 0; i < 29; i += 1) await acceptInvite(db, await onboarded(), code);
    await expectPgError(acceptInvite(db, await onboarded(), code), 'group_full');
  });

  it('GRP-R8: accept_invite가 groups 행을 for update로 잠근다(29명에서 차례로 두 명 수락 시 두 번째 group_full)', async () => {
    const def = await db.admin.query<{ d: string }>(
      `select pg_get_functiondef('public.accept_invite(text)'::regprocedure) as d`,
    );
    expect(def.rows[0]?.d).toMatch(/from\s+public\.groups[\s\S]*for\s+update/i);

    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const code = await makeInvite(db, a, gid);
    for (let i = 0; i < 28; i += 1) await acceptInvite(db, await onboarded(), code);
    const x = await onboarded();
    const y = await onboarded();
    // PGlite는 연결이 하나라 진짜 동시 실행은 못 한다. 같은 순서로 두 트랜잭션을 이어서 실행한다.
    const results = await Promise.allSettled([acceptInvite(db, x, code), acceptInvite(db, y, code)]);
    expect(results[0]?.status).toBe('fulfilled');
    expect(results[1]).toMatchObject({ status: 'rejected', reason: { message: 'group_full' } });
    const n = await db.admin.query<{ n: number }>(
      'select count(*)::int as n from public.group_members where group_id = $1 and left_at is null',
      [gid],
    );
    expect(n.rows[0]?.n).toBe(30);
  });

  it('GRP-R18: 그룹 10개면 create_group·accept_invite 모두 group_limit_reached, 나간 그룹은 세지 않음', async () => {
    const u = await onboarded();
    const groups: string[] = [];
    for (let i = 0; i < 10; i += 1) groups.push(await makeGroup(db, u, `그룹${i}`));
    await expectPgError(makeGroup(db, u, '열한번째'), 'group_limit_reached');
    const other = await onboarded();
    const og = await makeGroup(db, other);
    const code = await makeInvite(db, other, og);
    await expectPgError(acceptInvite(db, u, code), 'group_limit_reached');
    // 한 그룹을 나가면(다른 멤버가 있어 그룹은 남음) 다시 가능
    await addMember(db, groups[0]!, u);
    await db.as(u, (q) => q.query('select public.leave_group($1)', [groups[0]]));
    expect(await acceptInvite(db, u, code)).toBe(og);
  });

  it('GRP-R20: group_bans에 있으면 banned_from_group', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const code = await makeInvite(db, a, gid);
    const b = await onboarded();
    await db.admin.query('insert into public.group_bans (group_id, user_id, banned_by) values ($1, $2, $3)', [
      gid,
      b,
      a,
    ]);
    await expectPgError(acceptInvite(db, b, code), 'banned_from_group');
  });

  it('GRP-R20: group_bans는 owner만 select, 다른 멤버·비멤버는 0행', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const m = await addMember(db, gid, a);
    const banned = await onboarded();
    await db.admin.query('insert into public.group_bans (group_id, user_id, banned_by) values ($1, $2, $3)', [
      gid,
      banned,
      a,
    ]);
    const owner = await db.as(a, (q) => q.query('select 1 from public.group_bans where group_id = $1', [gid]));
    expect(owner.rows).toHaveLength(1);
    const member = await db.as(m, (q) => q.query('select 1 from public.group_bans where group_id = $1', [gid]));
    expect(member.rows).toHaveLength(0);
    const self = await db.as(banned, (q) => q.query('select 1 from public.group_bans where group_id = $1', [gid]));
    expect(self.rows).toHaveLength(0);
    const code = await pgErrorCode(
      db.as(a, (q) =>
        q.query('insert into public.group_bans (group_id, user_id, banned_by) values ($1, $2, $3)', [gid, m, a]),
      ),
    );
    expect(code).toBe('42501');
  });

  it('GRP-R11: 가입 시 들어왔어요 메시지(ref_type member, kind notice)', async () => {
    const a = await onboarded('방장');
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a, '새식구');
    const msgs = await messagesOf(gid);
    expect(msgs).toContainEqual({
      body: '새식구님이 들어왔어요',
      ref_type: 'member',
      ref_id: b,
      system_kind: 'notice',
      type: 'system',
    });
  });
});

describe('나가기', () => {
  it('GRP-R10: leave_group 후 left_at 설정, 그룹 데이터 0행, 나갔어요 메시지', async () => {
    const a = await onboarded('남는이');
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a, '떠나는이');
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));
    const row = await db.admin.query<{ left: boolean }>(
      'select left_at is not null as left from public.group_members where group_id = $1 and user_id = $2',
      [gid, b],
    );
    expect(row.rows).toEqual([{ left: true }]);
    for (const table of ['groups', 'group_members', 'messages']) {
      const col = table === 'groups' ? 'id' : 'group_id';
      const r = await db.as(b, (q) => q.query(`select 1 from public.${table} where ${col} = $1`, [gid]));
      expect({ table, n: r.rows.length }).toEqual({ table, n: 0 });
    }
    expect((await messagesOf(gid)).map((m) => m.body)).toContain('떠나는이님이 나갔어요');
  });

  it('GRP-R10: 멤버가 아니면 leave_group은 not_member', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    await expectPgError(
      db.as(await onboarded(), (q) => q.query('select public.leave_group($1)', [gid])),
      'not_member',
    );
  });

  it("GRP-R10: 마지막 멤버가 나가면 groups 행 삭제와 storage_deletions에 '{gid}/' 접두사", async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a);
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));
    await db.as(a, (q) => q.query('select public.leave_group($1)', [gid]));
    const g = await db.admin.query('select 1 from public.groups where id = $1', [gid]);
    expect(g.rows).toHaveLength(0);
    const rest = await db.admin.query<{ n: number }>(
      `select (select count(*) from public.group_members where group_id = $1)
            + (select count(*) from public.messages where group_id = $1)
            + (select count(*) from public.group_invites where group_id = $1)::int as n`,
      [gid],
    );
    expect(Number(rest.rows[0]?.n)).toBe(0);
    const d = await db.admin.query<{ bucket: string; path: string; is_prefix: boolean }>(
      'select bucket, path, is_prefix from public.storage_deletions where path = $1 order by bucket',
      [`${gid}/`],
    );
    // 그룹 접두사 삭제는 버킷마다 한 행(records, M5부터 chat-images)
    expect(d.rows).toEqual([
      { bucket: 'chat-images', path: `${gid}/`, is_prefix: true },
      { bucket: 'records', path: `${gid}/`, is_prefix: true },
    ]);
  });

  it('GRP-R15: owner가 나가면 joined_at 가장 이른 멤버가 owner, 방장이 되었어요 메시지', async () => {
    const a = await onboarded('첫방장');
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a, '둘째');
    await addMember(db, gid, a, '셋째');
    await db.as(a, (q) => q.query('select public.leave_group($1)', [gid]));
    const owners = await db.admin.query<{ user_id: string }>(
      `select user_id::text as user_id from public.group_members where group_id = $1 and role = 'owner' and left_at is null`,
      [gid],
    );
    expect(owners.rows).toEqual([{ user_id: b }]);
    const bodies = (await messagesOf(gid)).map((m) => m.body);
    expect(bodies).toContain('첫방장님이 나갔어요');
    expect(bodies).toContain('둘째님이 방장이 되었어요');
  });

  it('GRP-R16: 나간 멤버 행과 메시지는 남고 다른 멤버가 조회 가능', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a, '나간이');
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));
    const m = await db.as(a, (q) =>
      q.query<{ left: boolean }>(
        'select left_at is not null as left from public.group_members where group_id = $1 and user_id = $2',
        [gid, b],
      ),
    );
    expect(m.rows).toEqual([{ left: true }]);
    const msg = await db.as(a, (q) =>
      q.query<{ body: string }>(
        `select body from public.messages where group_id = $1 and ref_id = $2 and ref_type = 'member' order by created_at`,
        [gid, b],
      ),
    );
    expect(msg.rows.map((r) => r.body)).toEqual(['나간이님이 들어왔어요', '나간이님이 나갔어요']);
    // 나간 멤버의 프로필 이름도 계속 보인다(이름 옆 '(나감)' 표시용)
    const p = await db.as(a, (q) =>
      q.query<{ nickname: string }>('select nickname from public.public_profiles where id = $1', [b]),
    );
    expect(p.rows).toEqual([{ nickname: '나간이' }]);
  });

  it('GRP-R6: 나갔던 멤버가 다시 초대로 들어오면 같은 행을 되살린다(left_at null, role member)', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a);
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));
    await acceptInvite(db, b, await makeInvite(db, a, gid));
    const r = await db.admin.query<{ role: string; left_at: string | null }>(
      'select role, left_at from public.group_members where group_id = $1 and user_id = $2',
      [gid, b],
    );
    expect(r.rows).toEqual([{ role: 'member', left_at: null }]);
  });
});

describe('프로필 공개 범위', () => {
  it('AUTH-R10: 같은 그룹 멤버의 public_profiles는 보이고 다른 그룹 사람은 안 보임', async () => {
    const a = await onboarded('에이');
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a, '비비');
    const stranger = await onboarded('남남');
    await makeGroup(db, stranger, '남의 집');
    const seen = await db.as(a, (q) =>
      q.query<{ id: string }>('select id::text as id from public.public_profiles where id = any($1::uuid[])', [
        [b, stranger],
      ]),
    );
    expect(seen.rows.map((r) => r.id)).toEqual([b]);
    const prof = await db.as(a, (q) => q.query('select 1 from public.profiles where id = $1', [stranger]));
    expect(prof.rows).toHaveLength(0);
  });

  it('AUTH-R10: 같은 그룹 멤버도 남의 profiles 행은 0행, public_profiles로는 닉네임이 보임', async () => {
    const a = await onboarded('에이');
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a, '비비');
    const prof = await db.as(a, (q) =>
      q.query('select large_text, age_confirmed_at, last_seen_at, activity_status from public.profiles where id = $1', [
        b,
      ]),
    );
    expect(prof.rows).toHaveLength(0);
    const pub = await db.as(a, (q) =>
      q.query<{ nickname: string }>('select nickname from public.public_profiles where id = $1', [b]),
    );
    expect(pub.rows).toEqual([{ nickname: '비비' }]);
    // 본인 행은 그대로 읽는다
    const mine = await db.as(a, (q) => q.query('select large_text from public.profiles where id = $1', [a]));
    expect(mine.rows).toHaveLength(1);
  });

  it('GRP-R16: 나간 멤버의 public_profiles 닉네임은 남은 멤버에게 보임', async () => {
    const a = await onboarded('남은이');
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a, '떠난이');
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));
    const pub = await db.as(a, (q) => q.query('select nickname from public.public_profiles where id = $1', [b]));
    expect(pub.rows).toEqual([{ nickname: '떠난이' }]);
    // profiles 원본 행은 본인만(AUTH-R10). 다른 사람은 public_profiles로만 읽는다.
    const prof = await db.as(a, (q) => q.query('select nickname from public.profiles where id = $1', [b]));
    expect(prof.rows).toHaveLength(0);
  });

  it('GRP-R16: 나간 사람은 그 그룹 멤버의 프로필을 더 이상 못 봄(다른 공유 그룹이 없을 때)', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a);
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));
    const pub = await db.as(b, (q) => q.query('select 1 from public.public_profiles where id = $1', [a]));
    expect(pub.rows).toHaveLength(0);
    const prof = await db.as(b, (q) => q.query('select 1 from public.profiles where id = $1', [a]));
    expect(prof.rows).toHaveLength(0);
  });

  it('AUTH-R10: 그룹을 나간 사람은 그 그룹 멤버의 프로필을 더 이상 못 본다', async () => {
    const a = await onboarded();
    const gid = await makeGroup(db, a);
    const b = await addMember(db, gid, a);
    await db.as(b, (q) => q.query('select public.leave_group($1)', [gid]));
    const r = await db.as(b, (q) => q.query('select 1 from public.public_profiles where id = $1', [a]));
    expect(r.rows).toHaveLength(0);
  });
});
